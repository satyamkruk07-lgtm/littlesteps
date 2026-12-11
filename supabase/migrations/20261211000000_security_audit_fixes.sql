-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- Incremental Security Audit Remediation Migration
--
-- Target: Applied on top of 20261210000000_initial_schema.sql without modifying
--         existing migration history or dropping/recreating tables.
--
-- Fixes Implemented:
-- 1. Provider Document & Storage Security (lock under_review/approved/suspended
--    metadata and storage objects; preserve pending/rejected resubmission).
-- 2. Subscription Security (35-day max period constraint, start-date window
--    validation, server-derived 1-month end date in create_monthly_subscription).
-- 3. Deadlock Prevention (strict lock ordering: subscriptions -> daycare_centers
--    -> children -> availability_slots across booking and subscription flows).
-- 4. Availability Slot Protection (lock slot_type, starts_at, ends_at when
--    booked_count > 0 while preserving is_active deactivation).
-- 5. Booking Audit & Completion Security (lock status_changed_at/by on non-status
--    updates, restrict offline_settled to accepted/completed, block parent
--    self-completion).
-- 6. Audit Field Protection (immutable created_at across user-writable tables,
--    protected subscription cancelled_at outside genuine cancellations,
--    server-normalized insert timestamps).
-- 7. Pricing Plan & Provider Identity Hardening (protect referenced pricing plan
--    center_id/billing_unit/age_group; require re-verification and unpublish
--    centers when approved/under_review providers alter organization_name or
--    license_number).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. SUBSCRIPTION PERIOD CHECK CONSTRAINT (MAX 35 DAYS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS chk_subscriptions_period_max_35_days;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT chk_subscriptions_period_max_35_days
  CHECK (
    current_period_end > current_period_start
    AND current_period_end <= current_period_start + interval '35 days'
  );

-- ----------------------------------------------------------------------------
-- 2. SECURE HELPER FUNCTION FOR STORAGE OBJECT MUTATIONS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_modify_provider_storage_object(
  p_storage_path text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.is_admin()
    OR (
      p_storage_path IS NOT NULL
      AND p_storage_path !~ '(^|/)\.\.(/|$)'
      AND p_storage_path NOT LIKE '%//%'
      AND (storage.foldername(p_storage_path))[1] = (SELECT auth.uid())::text
      AND public.has_provider_profile()
      AND NOT EXISTS (
        SELECT 1
        FROM public.provider_documents pd
        WHERE pd.storage_bucket = 'provider-documents'
          AND pd.storage_path = p_storage_path
          AND pd.verification_status IN ('under_review', 'approved', 'suspended')
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_modify_provider_storage_object(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_modify_provider_storage_object(text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. HARDEN STORAGE POLICIES FOR PRIVATE 'provider-documents' BUCKET
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS storage_provider_docs_insert ON storage.objects;
CREATE POLICY storage_provider_docs_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'provider-documents'
    AND name !~ '(^|/)\.\.(/|$)'
    AND name NOT LIKE '%//%'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND public.has_provider_profile()
    AND NOT EXISTS (
      SELECT 1
      FROM public.provider_documents pd
      WHERE pd.storage_bucket = 'provider-documents'
        AND pd.storage_path = name
        AND pd.verification_status IN ('under_review', 'approved', 'suspended')
    )
  );

DROP POLICY IF EXISTS storage_provider_docs_update ON storage.objects;
CREATE POLICY storage_provider_docs_update
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'provider-documents'
    AND public.can_modify_provider_storage_object(name)
  )
  WITH CHECK (
    bucket_id = 'provider-documents'
    AND public.can_modify_provider_storage_object(name)
  );

DROP POLICY IF EXISTS storage_provider_docs_delete ON storage.objects;
CREATE POLICY storage_provider_docs_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'provider-documents'
    AND public.can_modify_provider_storage_object(name)
  );

-- ----------------------------------------------------------------------------
-- 4. HARDENED TRIGGER FUNCTIONS (PROFILES, CHILDREN, PROVIDERS, DOCUMENTS,
--    CENTERS, CAREGIVERS, PRICING PLANS, SLOTS, SUBSCRIPTIONS, BOOKINGS, REVIEWS)
-- ----------------------------------------------------------------------------

-- 4.1 profiles: lock id, created_at, and non-admin role changes
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'profiles.id is immutable';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'profiles.created_at is immutable';
  END IF;

  IF pg_trigger_depth() = 1 AND (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Unauthorized: role cannot be changed directly';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4.2 children: normalize created_at on insert; lock parent_id and created_at on update
CREATE OR REPLACE FUNCTION public.guard_child_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.parent_id := v_uid;
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'children.parent_id is immutable';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'children.created_at is immutable';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_children_guard ON public.children;
CREATE TRIGGER trg_children_guard
  BEFORE INSERT OR UPDATE ON public.children
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_child_changes();

-- 4.3 provider_profiles: protect created_at and trigger re-verification when
--     approved or under-review providers alter organization_name or license_number
CREATE OR REPLACE FUNCTION public.guard_provider_profile_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.user_id := v_uid;
      NEW.verification_status := 'pending';
      NEW.verified_at := NULL;
      NEW.verified_by := NULL;
      NEW.rejection_reason := NULL;
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'provider_profiles.user_id is immutable';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'provider_profiles.created_at is immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
       OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can modify verification status';
    END IF;

    -- Changing legal organization name or license number after review/approval
    -- automatically invalidates prior approval, resets to pending, and unpublishes centers.
    IF OLD.verification_status IN ('approved', 'under_review')
       AND (
         NEW.organization_name IS DISTINCT FROM OLD.organization_name
         OR NEW.license_number IS DISTINCT FROM OLD.license_number
       ) THEN
      NEW.verification_status := 'pending';
      NEW.verified_at := NULL;
      NEW.verified_by := NULL;
      NEW.rejection_reason := NULL;
    END IF;
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.verification_status = 'approved' THEN
      NEW.verified_at := COALESCE(NEW.verified_at, now());
      NEW.verified_by := COALESCE(NEW.verified_by, v_uid);
      NEW.rejection_reason := NULL;
      UPDATE public.profiles SET role = 'provider' WHERE id = NEW.user_id AND role <> 'provider';
    ELSE
      UPDATE public.daycare_centers
      SET is_published = false
      WHERE provider_id = NEW.id
        AND is_published = true;

      IF NEW.verification_status IN ('pending', 'under_review') THEN
        NEW.verified_at := NULL;
        NEW.verified_by := NULL;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_provider_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.verification_status = 'approved' THEN
      INSERT INTO public.notifications (user_id, type, title, body)
      VALUES (
        NEW.user_id,
        'provider_verified',
        'Provider verification approved',
        'Your organization has been verified. You may now publish daycare centers.'
      );
    ELSIF OLD.verification_status = 'approved' AND NEW.verification_status = 'pending' THEN
      INSERT INTO public.notifications (user_id, type, title, body)
      VALUES (
        NEW.user_id,
        'provider_rejected',
        'Provider re-verification required',
        'Changes to organization or license details require administrator re-verification. Published centers were unpublished.'
      );
    ELSIF NEW.verification_status IN ('rejected', 'suspended') THEN
      INSERT INTO public.notifications (user_id, type, title, body)
      VALUES (
        NEW.user_id,
        'provider_rejected',
        'Provider verification update',
        CASE
          WHEN NEW.verification_status = 'rejected' THEN 'Your provider verification requires updates before publishing.'
          ELSE 'Your provider verification has been suspended and published centers were unpublished.'
        END
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4.4 daycare_centers: normalize/lock created_at alongside publish & capacity checks
CREATE OR REPLACE FUNCTION public.guard_daycare_center_publish()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_peak_occupancy integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.created_at := now();
    END IF;
  ELSE
    IF NEW.provider_id IS DISTINCT FROM OLD.provider_id THEN
      RAISE EXCEPTION 'daycare_centers.provider_id is immutable';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'daycare_centers.created_at is immutable';
    END IF;
  END IF;

  IF NEW.is_published = true AND NOT public.is_provider_verified(NEW.provider_id) THEN
    RAISE EXCEPTION 'Provider must be verified by an administrator before publishing a daycare center';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.total_capacity < OLD.total_capacity THEN
    IF EXISTS (
      SELECT 1 FROM public.availability_slots s
      WHERE s.center_id = NEW.id AND s.capacity > NEW.total_capacity
    ) THEN
      RAISE EXCEPTION 'Cannot lower total_capacity below an existing availability slot capacity';
    END IF;

    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.id,
      now(),
      now() + interval '10 years'
    );
    IF NEW.total_capacity < v_peak_occupancy THEN
      RAISE EXCEPTION 'Cannot lower total_capacity (%) below current peak reserved occupancy (%)', NEW.total_capacity, v_peak_occupancy;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4.5 caregivers: normalize/lock created_at alongside background-check lock
CREATE OR REPLACE FUNCTION public.guard_caregiver_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.is_background_checked := false;
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.center_id IS DISTINCT FROM OLD.center_id THEN
    RAISE EXCEPTION 'caregivers.center_id is immutable';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'caregivers.created_at is immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.is_background_checked IS DISTINCT FROM OLD.is_background_checked THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can modify caregiver background check status';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4.6 provider_documents: lock metadata when under_review/approved/suspended;
--     preserve pending edits and rejected resubmission workflow (resets to pending)
CREATE OR REPLACE FUNCTION public.guard_provider_document_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_provider_user_id uuid;
  v_metadata_changed boolean;
BEGIN
  SELECT pp.user_id INTO v_provider_user_id
  FROM public.provider_profiles pp
  WHERE pp.id = NEW.provider_id;

  IF v_provider_user_id IS NULL THEN
    RAISE EXCEPTION 'Referenced provider profile does not exist';
  END IF;

  IF NEW.center_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.daycare_centers dc
      WHERE dc.id = NEW.center_id AND dc.provider_id = NEW.provider_id
    ) THEN
      RAISE EXCEPTION 'Document center_id does not belong to provider_id';
    END IF;
  END IF;

  IF NEW.caregiver_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.caregivers cg
      JOIN public.daycare_centers dc ON dc.id = cg.center_id
      WHERE cg.id = NEW.caregiver_id AND dc.provider_id = NEW.provider_id
    ) THEN
      RAISE EXCEPTION 'Document caregiver_id does not belong to provider_id';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.storage_path ~ '(^|/)\.\.(/|$)' OR NEW.storage_path LIKE '%//%' THEN
      RAISE EXCEPTION 'Invalid storage_path';
    END IF;

    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      IF NEW.storage_path NOT LIKE (v_uid::text || '/%') THEN
        RAISE EXCEPTION 'storage_path must be scoped under the authenticated provider user prefix';
      END IF;
      NEW.verification_status := 'pending';
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
      NEW.reviewer_notes := NULL;
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.provider_id IS DISTINCT FROM OLD.provider_id
     OR NEW.storage_bucket IS DISTINCT FROM OLD.storage_bucket
     OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Document ownership, storage path, and created_at are immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.reviewer_notes IS DISTINCT FROM OLD.reviewer_notes THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can review verification documents';
    END IF;

    v_metadata_changed := (
      NEW.document_type IS DISTINCT FROM OLD.document_type
      OR NEW.center_id IS DISTINCT FROM OLD.center_id
      OR NEW.caregiver_id IS DISTINCT FROM OLD.caregiver_id
      OR NEW.original_filename IS DISTINCT FROM OLD.original_filename
      OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
      OR NEW.file_size_bytes IS DISTINCT FROM OLD.file_size_bytes
      OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
    );

    IF v_metadata_changed THEN
      IF OLD.verification_status NOT IN ('pending', 'rejected') THEN
        RAISE EXCEPTION 'Unauthorized: document metadata cannot be modified while verification status is %', OLD.verification_status;
      END IF;

      -- Rejected documents automatically return to pending upon resubmission.
      IF OLD.verification_status = 'rejected' THEN
        NEW.verification_status := 'pending';
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
        NEW.reviewer_notes := NULL;
      END IF;
    END IF;
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.verification_status IN ('approved', 'rejected', 'suspended') THEN
      NEW.reviewed_by := COALESCE(NEW.reviewed_by, v_uid);
      NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4.7 pricing_plans: protect referenced plans against center_id, billing_unit,
--     and age_group changes; lock created_at
CREATE OR REPLACE FUNCTION public.guard_pricing_plan_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_has_references boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'pricing_plans.created_at is immutable';
  END IF;

  IF NEW.center_id IS DISTINCT FROM OLD.center_id
     OR NEW.billing_unit IS DISTINCT FROM OLD.billing_unit
     OR NEW.age_group IS DISTINCT FROM OLD.age_group THEN
    v_has_references := EXISTS (
      SELECT 1 FROM public.bookings b WHERE b.pricing_plan_id = OLD.id
    ) OR EXISTS (
      SELECT 1 FROM public.subscriptions s WHERE s.pricing_plan_id = OLD.id
    );

    IF v_has_references THEN
      RAISE EXCEPTION 'Cannot change center_id, billing_unit, or age_group on a pricing plan referenced by bookings or subscriptions';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pricing_plans_guard ON public.pricing_plans;
CREATE TRIGGER trg_pricing_plans_guard
  BEFORE INSERT OR UPDATE ON public.pricing_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_pricing_plan_changes();

-- 4.8 availability_slots: protect slot_type, starts_at, ends_at when booked_count > 0;
--     preserve is_active toggle; lock created_at
CREATE OR REPLACE FUNCTION public.guard_availability_slot_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_center_capacity integer;
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  SELECT dc.total_capacity INTO v_center_capacity
  FROM public.daycare_centers dc
  WHERE dc.id = NEW.center_id;

  IF v_center_capacity IS NULL THEN
    RAISE EXCEPTION 'Referenced daycare center does not exist';
  END IF;

  IF NEW.capacity > v_center_capacity THEN
    RAISE EXCEPTION 'Slot capacity (%) cannot exceed center total capacity (%)', NEW.capacity, v_center_capacity;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF pg_trigger_depth() = 1 AND v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.booked_count := 0;
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.center_id IS DISTINCT FROM OLD.center_id THEN
    RAISE EXCEPTION 'availability_slots.center_id is immutable';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'availability_slots.created_at is immutable';
  END IF;

  IF OLD.booked_count > 0 THEN
    IF NEW.slot_type IS DISTINCT FROM OLD.slot_type
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
       OR NEW.ends_at IS DISTINCT FROM OLD.ends_at THEN
      RAISE EXCEPTION 'Cannot modify slot_type, starts_at, or ends_at when active or historical bookings exist on the slot';
    END IF;
  END IF;

  IF NEW.booked_count IS DISTINCT FROM OLD.booked_count
     AND pg_trigger_depth() = 1
     AND v_uid IS NOT NULL
     AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Unauthorized: booked_count is managed exclusively by transactional booking workflows';
  END IF;

  IF NEW.capacity < NEW.booked_count THEN
    RAISE EXCEPTION 'Slot capacity (%) cannot be reduced below current booked_count (%)', NEW.capacity, NEW.booked_count;
  END IF;

  RETURN NEW;
END;
$$;

-- 4.9 subscriptions: validate start dates on non-admin inserts, enforce max 35-day
--     bounds, lock created_at, and protect cancelled_at outside cancellations
CREATE OR REPLACE FUNCTION public.guard_subscription_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_child_parent uuid;
  v_child_age_group text;
  v_center_capacity integer;
  v_center_published boolean;
  v_provider_status public.verification_status;
  v_plan public.pricing_plans%ROWTYPE;
  v_peak_occupancy integer;
  v_is_parent boolean;
  v_is_provider boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.parent_id := v_uid;
      NEW.status := 'pending';
      NEW.payment_status := 'unpaid_phase1';
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.approval_notes := NULL;
      NEW.cancelled_at := NULL;
      NEW.cancellation_reason := NULL;
      NEW.created_at := now();

      IF NEW.current_period_start < (now() - interval '5 minutes')
         OR NEW.current_period_start > (now() + interval '90 days') THEN
        RAISE EXCEPTION 'Subscription start date must be between 5 minutes ago and 90 days in the future';
      END IF;
    END IF;

    -- Lock hierarchy: daycare_centers -> children (new row does not exist yet)
    SELECT dc.total_capacity, dc.is_published, pp.verification_status
    INTO v_center_capacity, v_center_published, v_provider_status
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE dc.id = NEW.center_id
    FOR UPDATE OF dc;

    IF v_center_capacity IS NULL THEN
      RAISE EXCEPTION 'Daycare center not found';
    END IF;

    IF NOT v_center_published OR v_provider_status <> 'approved' THEN
      RAISE EXCEPTION 'Cannot subscribe to an unpublished or unverified daycare center';
    END IF;

    SELECT c.parent_id, c.age_group
    INTO v_child_parent, v_child_age_group
    FROM public.children c
    WHERE c.id = NEW.child_id
    FOR UPDATE;

    IF v_child_parent IS NULL OR v_child_parent <> NEW.parent_id THEN
      RAISE EXCEPTION 'Child record not found or not owned by parent';
    END IF;

    SELECT * INTO v_plan
    FROM public.pricing_plans pl
    WHERE pl.id = NEW.pricing_plan_id
      AND pl.center_id = NEW.center_id
      AND pl.is_active = true;

    IF v_plan.id IS NULL OR v_plan.billing_unit <> 'monthly' THEN
      RAISE EXCEPTION 'Selected pricing plan is not an active monthly plan for this center';
    END IF;

    IF v_plan.age_group IS NOT NULL AND v_plan.age_group <> v_child_age_group THEN
      RAISE EXCEPTION 'Child age group (%) does not match pricing plan age group (%)', v_child_age_group, v_plan.age_group;
    END IF;

    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.center_id,
      NEW.current_period_start,
      NEW.current_period_end
    );

    IF (v_peak_occupancy + 1) > v_center_capacity THEN
      RAISE EXCEPTION 'Center has reached unified physical capacity (%) for the requested subscription period', v_center_capacity;
    END IF;

    NEW.monthly_price_cents := v_plan.price_cents;
    NEW.currency := v_plan.currency;

    RETURN NEW;
  END IF;

  -- UPDATE path (caller already holds row lock on subscriptions; next lock is daycare_centers)
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.center_id IS DISTINCT FROM OLD.center_id
     OR NEW.pricing_plan_id IS DISTINCT FROM OLD.pricing_plan_id
     OR NEW.monthly_price_cents IS DISTINCT FROM OLD.monthly_price_cents
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.current_period_start IS DISTINCT FROM OLD.current_period_start
     OR NEW.current_period_end IS DISTINCT FROM OLD.current_period_end
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Core subscription attributes cannot be modified after creation';
  END IF;

  v_is_parent := (v_uid = OLD.parent_id);
  v_is_provider := public.owns_center(OLD.center_id);

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
       AND NOT (v_is_provider AND NOT v_is_parent) THEN
      RAISE EXCEPTION 'Unauthorized: only center provider or administrator can update offline payment status';
    END IF;
    IF NEW.approval_notes IS DISTINCT FROM OLD.approval_notes
       AND NOT (v_is_provider AND NOT v_is_parent) THEN
      RAISE EXCEPTION 'Unauthorized: only center provider or administrator can edit approval_notes';
    END IF;
    IF NEW.approved_by IS DISTINCT FROM OLD.approved_by OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
      RAISE EXCEPTION 'approved_by and approved_at are managed automatically on approval';
    END IF;

    -- Protect cancelled_at and cancellation_reason outside genuine cancellation transitions
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
      IF NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at THEN
        RAISE EXCEPTION 'Unauthorized: cancelled_at cannot be modified without a cancellation transition';
      END IF;
      IF OLD.status <> 'cancelled' AND NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason THEN
        RAISE EXCEPTION 'Unauthorized: cancellation_reason can only be set upon cancellation';
      END IF;
    ELSIF NEW.status <> 'cancelled' THEN
      IF NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at THEN
        RAISE EXCEPTION 'Unauthorized: cancelled_at can only be set when cancelling';
      END IF;
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('cancelled', 'expired') AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Terminal subscription status (%) cannot transition', OLD.status;
    END IF;

    IF NEW.status = 'active' THEN
      IF v_uid IS NOT NULL AND NOT ((v_is_provider AND NOT v_is_parent) OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized: only the center provider or an administrator can activate a subscription';
      END IF;
      IF OLD.status NOT IN ('pending', 'paused') THEN
        RAISE EXCEPTION 'Cannot activate subscription from status %', OLD.status;
      END IF;

      SELECT dc.total_capacity INTO v_center_capacity
      FROM public.daycare_centers dc
      WHERE dc.id = OLD.center_id
      FOR UPDATE;

      v_peak_occupancy := public.get_center_peak_occupancy(
        OLD.center_id,
        OLD.current_period_start,
        OLD.current_period_end
      );

      IF (v_peak_occupancy + 1) > v_center_capacity THEN
        RAISE EXCEPTION 'Cannot activate subscription: unified physical capacity (%) would be exceeded by existing bookings/subscriptions', v_center_capacity;
      END IF;

      IF OLD.status = 'pending' THEN
        NEW.approved_by := COALESCE(v_uid, NEW.approved_by);
        NEW.approved_at := COALESCE(NEW.approved_at, now());
      END IF;
    ELSIF NEW.status = 'paused' THEN
      IF v_uid IS NOT NULL AND NOT (v_is_provider OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized: only provider or administrator can pause a subscription';
      END IF;
      IF OLD.status <> 'active' THEN
        RAISE EXCEPTION 'Subscription can only be paused when active';
      END IF;
    ELSIF NEW.status = 'cancelled' THEN
      IF v_uid IS NOT NULL AND NOT (v_is_parent OR v_is_provider OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized cancellation';
      END IF;
      IF v_uid IS NOT NULL AND NOT v_is_admin THEN
        NEW.cancelled_at := now();
      ELSE
        NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
      END IF;
    ELSIF NEW.status = 'expired' THEN
      IF v_uid IS NOT NULL AND NOT (v_is_provider OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized expiration';
      END IF;
    ELSE
      RAISE EXCEPTION 'Invalid subscription transition from % to %', OLD.status, NEW.status;
    END IF;
  END IF;

  IF NEW.status = 'pending' AND NEW.payment_status <> 'unpaid_phase1' THEN
    RAISE EXCEPTION 'Pending subscriptions cannot be marked settled prior to approval';
  END IF;

  RETURN NEW;
END;
$$;

-- 4.10 bookings INSERT: enforce strict lock order
--      subscriptions (if monthly) -> daycare_centers -> children -> availability_slots
--      and normalize created_at for non-admin inserts
CREATE OR REPLACE FUNCTION public.handle_booking_insert_and_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_center_capacity integer;
  v_center_published boolean;
  v_provider_status public.verification_status;
  v_child_parent uuid;
  v_child_age_group text;
  v_plan public.pricing_plans%ROWTYPE;
  v_slot public.availability_slots%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_peak_occupancy integer;
  v_used_monthly_hours numeric;
  v_new_booking_hours numeric;
  v_units integer;
BEGIN
  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    NEW.parent_id := v_uid;
    NEW.status := 'requested';
    NEW.payment_status := 'unpaid_phase1';
    NEW.post_completion_contact_authorized := false;
    NEW.provider_notes := NULL;
    NEW.created_at := now();
  END IF;

  -- Strict deterministic lock order:
  -- 1. subscriptions (if monthly) -> 2. daycare_centers -> 3. children -> 4. availability_slots
  -- Locking subscriptions BEFORE daycare_centers matches UPDATE public.subscriptions -> daycare_centers
  -- in guard_subscription_changes() and prevents deadlocks.
  IF NEW.booking_type = 'monthly' THEN
    IF NEW.subscription_id IS NULL THEN
      RAISE EXCEPTION 'Monthly bookings require an active subscription';
    END IF;

    SELECT * INTO v_sub
    FROM public.subscriptions sub
    WHERE sub.id = NEW.subscription_id
    FOR UPDATE;

    IF v_sub.id IS NULL
       OR v_sub.parent_id <> NEW.parent_id
       OR v_sub.child_id <> NEW.child_id
       OR v_sub.center_id <> NEW.center_id
       OR v_sub.pricing_plan_id <> NEW.pricing_plan_id THEN
      RAISE EXCEPTION 'Subscription does not match parent, child, center, or pricing plan';
    END IF;

    IF v_sub.status <> 'active' THEN
      RAISE EXCEPTION 'Subscription must be active to create monthly bookings';
    END IF;
  END IF;

  SELECT dc.total_capacity, dc.is_published, pp.verification_status
  INTO v_center_capacity, v_center_published, v_provider_status
  FROM public.daycare_centers dc
  JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = NEW.center_id
  FOR UPDATE OF dc;

  IF v_center_capacity IS NULL THEN
    RAISE EXCEPTION 'Daycare center not found';
  END IF;

  IF NOT v_center_published OR v_provider_status <> 'approved' THEN
    RAISE EXCEPTION 'Bookings are only allowed at published, verified daycare centers';
  END IF;

  SELECT c.parent_id, c.age_group
  INTO v_child_parent, v_child_age_group
  FROM public.children c
  WHERE c.id = NEW.child_id
  FOR UPDATE;

  IF v_child_parent IS NULL OR v_child_parent <> NEW.parent_id THEN
    RAISE EXCEPTION 'Child record not found or not owned by parent';
  END IF;

  SELECT * INTO v_plan
  FROM public.pricing_plans pl
  WHERE pl.id = NEW.pricing_plan_id
    AND pl.center_id = NEW.center_id
    AND pl.is_active = true;

  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Active pricing plan not found for this center';
  END IF;

  IF v_plan.billing_unit::text <> NEW.booking_type::text THEN
    RAISE EXCEPTION 'Pricing plan billing unit (%) does not match booking type (%)', v_plan.billing_unit, NEW.booking_type;
  END IF;

  IF v_plan.age_group IS NOT NULL AND v_plan.age_group <> v_child_age_group THEN
    RAISE EXCEPTION 'Child age group (%) does not match pricing plan age group (%)', v_child_age_group, v_plan.age_group;
  END IF;

  IF NEW.booking_type IN ('hourly', 'daily') THEN
    IF NEW.slot_id IS NULL OR NEW.subscription_id IS NOT NULL THEN
      RAISE EXCEPTION 'Hourly and daily bookings require an availability slot and no subscription';
    END IF;

    SELECT * INTO v_slot
    FROM public.availability_slots s
    WHERE s.id = NEW.slot_id
      AND s.center_id = NEW.center_id
    FOR UPDATE;

    IF v_slot.id IS NULL OR NOT v_slot.is_active THEN
      RAISE EXCEPTION 'Availability slot is missing or inactive for this center';
    END IF;

    IF v_slot.slot_type::text <> NEW.booking_type::text THEN
      RAISE EXCEPTION 'Availability slot type (%) does not match booking type (%)', v_slot.slot_type, NEW.booking_type;
    END IF;

    IF v_slot.starts_at <= now() THEN
      RAISE EXCEPTION 'Cannot book an availability slot that has already started';
    END IF;

    IF v_slot.booked_count >= v_slot.capacity THEN
      RAISE EXCEPTION 'Availability slot is at full capacity';
    END IF;

    NEW.starts_at := v_slot.starts_at;
    NEW.ends_at := v_slot.ends_at;
    NEW.currency := v_plan.currency;

    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.center_id,
      NEW.starts_at,
      NEW.ends_at
    );

    IF (v_peak_occupancy + 1) > v_center_capacity THEN
      RAISE EXCEPTION 'Center physical capacity (%) reached when combining active subscriptions and drop-in bookings', v_center_capacity;
    END IF;

    IF NEW.booking_type = 'hourly' THEN
      v_units := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (NEW.ends_at - NEW.starts_at)) / 3600.0)::integer);
    ELSE
      v_units := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (NEW.ends_at - NEW.starts_at)) / 86400.0)::integer);
    END IF;
    NEW.total_price_cents := v_units * v_plan.price_cents;

  ELSE
    IF NEW.slot_id IS NOT NULL THEN
      SELECT * INTO v_slot
      FROM public.availability_slots s
      WHERE s.id = NEW.slot_id
        AND s.center_id = NEW.center_id
      FOR UPDATE;

      IF v_slot.id IS NULL OR NOT v_slot.is_active THEN
        RAISE EXCEPTION 'Availability slot is missing or inactive for this center';
      END IF;

      IF v_slot.starts_at <= now() THEN
        RAISE EXCEPTION 'Cannot book an availability slot that has already started';
      END IF;

      IF v_slot.starts_at < v_sub.current_period_start OR v_slot.ends_at > v_sub.current_period_end THEN
        RAISE EXCEPTION 'Slot window falls outside the active subscription period';
      END IF;

      IF v_slot.booked_count >= v_slot.capacity THEN
        RAISE EXCEPTION 'Availability slot is at full capacity';
      END IF;

      NEW.starts_at := v_slot.starts_at;
      NEW.ends_at := v_slot.ends_at;
    ELSE
      IF NEW.starts_at < v_sub.current_period_start OR NEW.ends_at > v_sub.current_period_end THEN
        RAISE EXCEPTION 'Booking window falls outside the active subscription period';
      END IF;

      IF NEW.starts_at <= now() THEN
        RAISE EXCEPTION 'Booking start time must be in the future';
      END IF;
    END IF;

    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.center_id,
      NEW.starts_at,
      NEW.ends_at
    );
    IF v_peak_occupancy > v_center_capacity THEN
      RAISE EXCEPTION 'Center physical capacity (%) exceeded for the selected period', v_center_capacity;
    END IF;

    IF v_plan.included_hours_per_month IS NOT NULL THEN
      SELECT COALESCE(
        SUM(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600.0),
        0
      )
      INTO v_used_monthly_hours
      FROM public.bookings b
      WHERE b.subscription_id = NEW.subscription_id
        AND b.status IN ('requested', 'accepted', 'completed')
        AND b.starts_at >= v_sub.current_period_start
        AND b.ends_at <= v_sub.current_period_end;

      v_new_booking_hours := EXTRACT(EPOCH FROM (NEW.ends_at - NEW.starts_at)) / 3600.0;

      IF (v_used_monthly_hours + v_new_booking_hours) > v_plan.included_hours_per_month THEN
        RAISE EXCEPTION 'Monthly subscription included hours (%) exceeded', v_plan.included_hours_per_month;
      END IF;
    END IF;

    NEW.currency := v_plan.currency;
    NEW.total_price_cents := 0;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.child_id = NEW.child_id
      AND b.status IN ('requested', 'accepted')
      AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'Child already has an active or requested booking during this time window';
  END IF;

  IF NEW.slot_id IS NOT NULL THEN
    UPDATE public.availability_slots
    SET booked_count = booked_count + 1
    WHERE id = NEW.slot_id;
  END IF;

  NEW.status_changed_at := now();
  NEW.status_changed_by := COALESCE(v_uid, NEW.parent_id);

  RETURN NEW;
END;
$$;

-- 4.11 bookings UPDATE: lock status_changed_at/by on non-status updates,
--      restrict offline_settled to accepted/completed, and require non-parent
--      provider for marking bookings completed
CREATE OR REPLACE FUNCTION public.handle_booking_update_and_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_is_parent boolean := (v_uid = OLD.parent_id);
  v_is_provider boolean := public.owns_center(OLD.center_id);
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.center_id IS DISTINCT FROM OLD.center_id
     OR NEW.slot_id IS DISTINCT FROM OLD.slot_id
     OR NEW.pricing_plan_id IS DISTINCT FROM OLD.pricing_plan_id
     OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
     OR NEW.booking_type IS DISTINCT FROM OLD.booking_type
     OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
     OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
     OR NEW.total_price_cents IS DISTINCT FROM OLD.total_price_cents
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Core booking attributes are immutable after creation';
  END IF;

  IF pg_trigger_depth() = 1 AND v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.parent_notes IS DISTINCT FROM OLD.parent_notes AND NOT v_is_parent THEN
      RAISE EXCEPTION 'Unauthorized: only the parent can edit parent_notes';
    END IF;
    IF NEW.provider_notes IS DISTINCT FROM OLD.provider_notes AND NOT v_is_provider THEN
      RAISE EXCEPTION 'Unauthorized: only the center provider can edit provider_notes';
    END IF;
    IF NEW.post_completion_contact_authorized IS DISTINCT FROM OLD.post_completion_contact_authorized AND NOT v_is_parent THEN
      RAISE EXCEPTION 'Unauthorized: only the parent or administrator can update completed-booking contact authorization';
    END IF;
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
       AND NOT (v_is_provider AND NOT v_is_parent) THEN
      RAISE EXCEPTION 'Unauthorized: only the center provider or administrator can update offline payment status';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND (
         NEW.status_changed_at IS DISTINCT FROM OLD.status_changed_at
         OR NEW.status_changed_by IS DISTINCT FROM OLD.status_changed_by
       ) THEN
      RAISE EXCEPTION 'Unauthorized: status audit fields cannot be modified without a status change';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('rejected', 'cancelled', 'completed') THEN
      RAISE EXCEPTION 'Booking in terminal status (%) cannot transition', OLD.status;
    END IF;

    IF OLD.status = 'requested' THEN
      IF NEW.status = 'cancelled' THEN
        IF v_uid IS NOT NULL AND NOT (v_is_parent OR v_is_admin OR pg_trigger_depth() > 1) THEN
          RAISE EXCEPTION 'Unauthorized: only parent or admin can cancel a requested booking';
        END IF;
      ELSIF NEW.status IN ('accepted', 'rejected') THEN
        IF v_uid IS NOT NULL AND NOT ((v_is_provider AND NOT v_is_parent) OR v_is_admin) THEN
          RAISE EXCEPTION 'Unauthorized: only the center provider or admin can accept or reject a booking';
        END IF;
      ELSE
        RAISE EXCEPTION 'Invalid booking transition from requested to %', NEW.status;
      END IF;
    ELSIF OLD.status = 'accepted' THEN
      IF NEW.status = 'cancelled' THEN
        IF v_uid IS NOT NULL AND NOT (v_is_parent OR v_is_provider OR v_is_admin OR pg_trigger_depth() > 1) THEN
          RAISE EXCEPTION 'Unauthorized cancellation';
        END IF;
      ELSIF NEW.status = 'completed' THEN
        IF v_uid IS NOT NULL AND NOT ((v_is_provider AND NOT v_is_parent) OR v_is_admin) THEN
          RAISE EXCEPTION 'Unauthorized: only the center provider (non-parent) or admin can mark a booking completed';
        END IF;
      ELSE
        RAISE EXCEPTION 'Invalid booking transition from accepted to %', NEW.status;
      END IF;
    END IF;

    IF OLD.slot_id IS NOT NULL
       AND OLD.status IN ('requested', 'accepted')
       AND NEW.status IN ('rejected', 'cancelled') THEN
      PERFORM 1 FROM public.availability_slots WHERE id = OLD.slot_id FOR UPDATE;
      UPDATE public.availability_slots
      SET booked_count = GREATEST(booked_count - 1, 0)
      WHERE id = OLD.slot_id;
    END IF;

    NEW.status_changed_at := now();
    NEW.status_changed_by := COALESCE(v_uid, NEW.status_changed_by);
  END IF;

  IF NEW.status IN ('requested', 'rejected') AND NEW.payment_status <> 'unpaid_phase1' THEN
    RAISE EXCEPTION 'Bookings in status % cannot be marked offline_settled', NEW.status;
  END IF;

  IF NEW.payment_status = 'offline_settled'
     AND NEW.payment_status IS DISTINCT FROM OLD.payment_status
     AND NEW.status NOT IN ('accepted', 'completed') THEN
    RAISE EXCEPTION 'Offline settlement can only be recorded on accepted or completed bookings';
  END IF;

  RETURN NEW;
END;
$$;

-- 4.12 reviews: normalize/lock created_at
CREATE OR REPLACE FUNCTION public.guard_review_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.parent_id := v_uid;
      NEW.is_published := true;
      NEW.created_at := now();
    END IF;

    SELECT * INTO v_booking
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;

    IF v_booking.id IS NULL
       OR v_booking.parent_id <> NEW.parent_id
       OR v_booking.center_id <> NEW.center_id
       OR v_booking.status <> 'completed' THEN
      RAISE EXCEPTION 'Reviews require a completed booking owned by the reviewing parent at the target center';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.booking_id IS DISTINCT FROM OLD.booking_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.center_id IS DISTINCT FROM OLD.center_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Review references (booking_id, parent_id, center_id) and created_at are immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF OLD.is_published = false AND NEW.is_published = true THEN
      RAISE EXCEPTION 'Unauthorized: moderated reviews can only be republished by an administrator';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. HARDENED RPC: create_monthly_subscription (SERVER-DERIVED 1-MONTH END DATE)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_monthly_subscription(
  p_child_id uuid,
  p_center_id uuid,
  p_pricing_plan_id uuid,
  p_period_start timestamptz DEFAULT now(),
  p_period_end timestamptz DEFAULT NULL
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_period_start := COALESCE(p_period_start, now());

  IF p_period_end IS NOT NULL THEN
    IF p_period_end <= v_period_start OR p_period_end > (v_period_start + interval '35 days') THEN
      RAISE EXCEPTION 'Subscription period cannot exceed 35 days';
    END IF;
  END IF;

  -- Derive authoritative subscription period end server-side as exactly 1 calendar month.
  v_period_end := v_period_start + interval '1 month';

  INSERT INTO public.subscriptions (
    parent_id,
    child_id,
    center_id,
    pricing_plan_id,
    status,
    payment_status,
    monthly_price_cents,
    current_period_start,
    current_period_end
  )
  VALUES (
    v_uid,
    p_child_id,
    p_center_id,
    p_pricing_plan_id,
    'pending',
    'unpaid_phase1',
    1,
    v_period_start,
    v_period_end
  )
  RETURNING * INTO v_sub;

  RETURN v_sub;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. EXPLICIT FUNCTION PERMISSIONS (IDEMPOTENT REVOKE/GRANT)
-- ----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.guard_profile_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_child_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_provider_profile_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_provider_verification_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_daycare_center_publish() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_caregiver_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_provider_document_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_pricing_plan_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_availability_slot_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_subscription_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_booking_insert_and_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_booking_update_and_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_review_changes() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_monthly_subscription(
  uuid, uuid, uuid, timestamptz, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_monthly_subscription(
  uuid, uuid, uuid, timestamptz, timestamptz
) TO authenticated;

COMMIT;
