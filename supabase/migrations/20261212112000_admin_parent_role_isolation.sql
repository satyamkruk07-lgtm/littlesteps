-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- Incremental Migration: Admin-Only Role Isolation from Parent & Provider Flows
--
-- Purpose:
--   Closes the database-layer authorization gap where an active administrator
--   (public.admin_users.is_active = true) whose preserved minimal identity row
--   in public.profiles retains role = 'parent' could pass `(SELECT auth.uid()) =
--   parent_id` RLS policies or invoke Parent-only SECURITY INVOKER RPCs via
--   direct PostgREST/RPC requests, or self-onboard as a Provider.
--
-- Preserves:
--   - All historical migrations (20261210000000, 20261211000000, 20261212000000).
--   - All Admin oversight SELECT/UPDATE/DELETE policies and moderation RPCs.
--   - All Parent and Provider workflows for non-admin users.
--   - Existing table grants, RLS activation, and RPC signatures.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. PARENT-ONLY RLS POLICIES: EXCLUDE ACTIVE ADMINISTRATORS (NOT public.is_admin())
-- ----------------------------------------------------------------------------

-- 1.1 public.children (INSERT / UPDATE / DELETE are Parent-only; SELECT keeps
--     OR public.is_admin() oversight)
DROP POLICY IF EXISTS children_insert_policy ON public.children;
CREATE POLICY children_insert_policy
  ON public.children FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND NOT public.is_admin()
  );

DROP POLICY IF EXISTS children_update_policy ON public.children;
CREATE POLICY children_update_policy
  ON public.children FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    AND NOT public.is_admin()
  )
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND NOT public.is_admin()
  );

DROP POLICY IF EXISTS children_delete_policy ON public.children;
CREATE POLICY children_delete_policy
  ON public.children FOR DELETE
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    AND NOT public.is_admin()
  );

-- 1.2 public.bookings (INSERT is Parent-only; SELECT/UPDATE retain Admin oversight)
DROP POLICY IF EXISTS bookings_insert_policy ON public.bookings;
CREATE POLICY bookings_insert_policy
  ON public.bookings FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND status = 'requested'
    AND payment_status = 'unpaid_phase1'
    AND post_completion_contact_authorized = false
    AND NOT public.is_admin()
  );

-- 1.3 public.subscriptions (INSERT is Parent-only; SELECT/UPDATE retain Admin oversight)
DROP POLICY IF EXISTS subscriptions_insert_policy ON public.subscriptions;
CREATE POLICY subscriptions_insert_policy
  ON public.subscriptions FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND status = 'pending'
    AND payment_status = 'unpaid_phase1'
    AND approved_by IS NULL
    AND approved_at IS NULL
    AND NOT public.is_admin()
  );

-- 1.4 public.reviews (INSERT is Parent-only; SELECT/UPDATE/DELETE retain Admin oversight)
DROP POLICY IF EXISTS reviews_insert_policy ON public.reviews;
CREATE POLICY reviews_insert_policy
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND NOT public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 2. SELF-SERVICE PROVIDER ONBOARDING / CREATION POLICIES: EXCLUDE ADMINS
-- ----------------------------------------------------------------------------

-- 2.1 public.provider_profiles (prevent active Admins from self-onboarding as providers;
--     SELECT/UPDATE/DELETE retain Admin verification & moderation access)
DROP POLICY IF EXISTS provider_profiles_insert_policy ON public.provider_profiles;
CREATE POLICY provider_profiles_insert_policy
  ON public.provider_profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND verification_status = 'pending'
    AND verified_at IS NULL
    AND verified_by IS NULL
    AND rejection_reason IS NULL
    AND NOT public.is_admin()
  );

-- 2.2 public.daycare_centers (INSERT is Provider-owned only; SELECT/UPDATE/DELETE retain Admin oversight)
DROP POLICY IF EXISTS daycare_centers_insert_policy ON public.daycare_centers;
CREATE POLICY daycare_centers_insert_policy
  ON public.daycare_centers FOR INSERT
  TO authenticated
  WITH CHECK (
    public.owns_provider_profile(provider_id)
    AND (is_published = false OR public.is_provider_verified(provider_id))
    AND NOT public.is_admin()
  );

-- 2.3 public.provider_documents (INSERT is Provider-owned only; SELECT/UPDATE/DELETE retain Admin oversight)
DROP POLICY IF EXISTS provider_documents_insert_policy ON public.provider_documents;
CREATE POLICY provider_documents_insert_policy
  ON public.provider_documents FOR INSERT
  TO authenticated
  WITH CHECK (
    public.owns_provider_profile(provider_id)
    AND verification_status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND reviewer_notes IS NULL
    AND storage_path LIKE ((SELECT auth.uid())::text || '/%')
    AND NOT public.is_admin()
  );

-- 2.4 storage.objects (preserve 20261211000000_security_audit_fixes.sql checks + exclude Admins from self-upload)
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
    AND NOT public.is_admin()
    AND NOT EXISTS (
      SELECT 1
      FROM public.provider_documents pd
      WHERE pd.storage_bucket = 'provider-documents'
        AND pd.storage_path = name
        AND pd.verification_status IN ('under_review', 'approved', 'suspended')
    )
  );

-- ----------------------------------------------------------------------------
-- 3. PARENT-ONLY SECURITY-INVOKER RPCs: EXPLICITLY REJECT ACTIVE ADMINS
-- ----------------------------------------------------------------------------

-- 3.1 public.create_booking(...) — preserves exact signature and logic from
--     20261210000000_initial_schema.sql while rejecting active Admins
CREATE OR REPLACE FUNCTION public.create_booking(
  p_child_id uuid,
  p_center_id uuid,
  p_pricing_plan_id uuid,
  p_booking_type public.booking_type,
  p_slot_id uuid DEFAULT NULL,
  p_subscription_id uuid DEFAULT NULL,
  p_starts_at timestamptz DEFAULT NULL,
  p_ends_at timestamptz DEFAULT NULL,
  p_parent_notes text DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator accounts cannot create parent bookings'
      USING ERRCODE = '42501';
  END IF;

  IF p_booking_type = 'monthly' AND p_slot_id IS NULL AND (p_starts_at IS NULL OR p_ends_at IS NULL) THEN
    RAISE EXCEPTION 'p_starts_at and p_ends_at are required for monthly bookings without a slot';
  END IF;

  INSERT INTO public.bookings (
    parent_id,
    child_id,
    center_id,
    slot_id,
    pricing_plan_id,
    subscription_id,
    booking_type,
    status,
    starts_at,
    ends_at,
    total_price_cents,
    parent_notes
  )
  VALUES (
    v_uid,
    p_child_id,
    p_center_id,
    p_slot_id,
    p_pricing_plan_id,
    p_subscription_id,
    p_booking_type,
    'requested',
    COALESCE(p_starts_at, now() + interval '1 hour'),
    COALESCE(p_ends_at, now() + interval '2 hours'),
    0,
    p_parent_notes
  )
  RETURNING * INTO v_booking;

  RETURN v_booking;
END;
$$;

-- 3.2 public.create_monthly_subscription(...) — preserves exact signature and
--     server-derived 1-month logic from 20261211000000_security_audit_fixes.sql
--     while rejecting active Admins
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

  IF public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator accounts cannot create parent subscriptions'
      USING ERRCODE = '42501';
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

-- Preserve least-privilege execute grants on updated RPCs
REVOKE ALL ON FUNCTION public.create_booking(
  uuid, uuid, uuid, public.booking_type, uuid, uuid, timestamptz, timestamptz, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking(
  uuid, uuid, uuid, public.booking_type, uuid, uuid, timestamptz, timestamptz, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.create_monthly_subscription(
  uuid, uuid, uuid, timestamptz, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_monthly_subscription(
  uuid, uuid, uuid, timestamptz, timestamptz
) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
