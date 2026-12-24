-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- CONSOLIDATED PROPOSED MIGRATION (DO NOT APPLY WITHOUT EXPLICIT APPROVAL)
-- Supersedes unapplied proposals:
--   - 20261224000000_public_discovery_rls_fix.sql
--   - 20261224014000_safe_public_catalog_views.sql
--   - 20261224015000_safe_public_catalog_views_v2.sql
--
-- Purpose:
--   1. Option A Safe Public Catalog Views (`public_daycare_centers`,
--      `public_caregivers`, `public_pricing_plans`, `public_availability_slots`,
--      `public_reviews`) with `security_barrier = true, security_invoker = false`
--      and exact public column allowlists.
--   2. Base-table privilege hardening (`REVOKE ALL ... FROM PUBLIC, anon`) across
--      `provider_profiles` and the 5 catalog tables + `TO authenticated` RLS.
--   3. Least-privilege EXECUTE hardening (`REVOKE ALL ... FROM PUBLIC, anon`)
--      across all 7 ownership/admin/visibility helper functions.
--   4. Daycare Description Moderation: separates `description` (provider
--      draft/submission) from `approved_description` (Admin-approved public text).
--   5. Caregiver Background Proof & Bio Moderation: enforces Admin attribution
--      (`bg_verified_by` / `bg_verified_at` via CHECK constraint) and separates
--      `bio` from `approved_bio`.
--   6. Review Pre-Publication Moderation: switches `reviews.is_published` DEFAULT
--      to `false`, blocks Parent self-publishing on INSERT/UPDATE, requires Admin
--      attribution (`moderated_by` / `moderated_at`), and logs moderation events
--      in `public.content_moderation_logs`.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. DAYCARE DESCRIPTION MODERATION SCHEMA & SAFE BACKFILL
-- ----------------------------------------------------------------------------

ALTER TABLE public.daycare_centers
  ADD COLUMN IF NOT EXISTS approved_description text
    CHECK (approved_description IS NULL OR char_length(approved_description) <= 2000),
  ADD COLUMN IF NOT EXISTS description_moderation_status text NOT NULL DEFAULT 'pending'
    CHECK (description_moderation_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS description_moderated_by uuid
    REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description_moderated_at timestamptz,
  ADD COLUMN IF NOT EXISTS description_rejection_reason text
    CHECK (description_rejection_reason IS NULL OR char_length(description_rejection_reason) <= 500);

-- Preserve existing `description` intact; hold non-empty unreviewed text out of
-- `approved_description` until an Admin reviews it.
UPDATE public.daycare_centers
SET
  approved_description = NULL,
  description_moderation_status = CASE
    WHEN NULLIF(btrim(COALESCE(description, '')), '') IS NULL THEN 'approved'
    ELSE 'pending'
  END,
  description_moderated_by = NULL,
  description_moderated_at = NULL,
  description_rejection_reason = NULL
WHERE description_moderated_by IS NULL;

-- ----------------------------------------------------------------------------
-- 2. CAREGIVER BACKGROUND VERIFICATION PROOF & BIO MODERATION
-- ----------------------------------------------------------------------------

ALTER TABLE public.caregivers
  ADD COLUMN IF NOT EXISTS bg_verified_by uuid
    REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bg_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_bio text
    CHECK (approved_bio IS NULL OR char_length(approved_bio) <= 800),
  ADD COLUMN IF NOT EXISTS bio_moderation_status text NOT NULL DEFAULT 'pending'
    CHECK (bio_moderation_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS bio_moderated_by uuid
    REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bio_moderated_at timestamptz,
  ADD COLUMN IF NOT EXISTS bio_rejection_reason text
    CHECK (bio_rejection_reason IS NULL OR char_length(bio_rejection_reason) <= 500);

-- Require Admin attribution whenever is_background_checked = true; reset any
-- legacy unattributed true flags safely for fresh Admin sign-off without
-- deleting caregiver rows or overwriting submitted bios.
UPDATE public.caregivers
SET
  is_background_checked = false,
  bg_verified_by = NULL,
  bg_verified_at = NULL
WHERE is_background_checked = true
  AND (bg_verified_by IS NULL OR bg_verified_at IS NULL);

UPDATE public.caregivers
SET
  approved_bio = NULL,
  bio_moderation_status = CASE
    WHEN NULLIF(btrim(COALESCE(bio, '')), '') IS NULL THEN 'approved'
    ELSE 'pending'
  END,
  bio_moderated_by = NULL,
  bio_moderated_at = NULL,
  bio_rejection_reason = NULL
WHERE bio_moderated_by IS NULL;

ALTER TABLE public.caregivers
  DROP CONSTRAINT IF EXISTS chk_caregivers_bg_admin_proof;

ALTER TABLE public.caregivers
  ADD CONSTRAINT chk_caregivers_bg_admin_proof
  CHECK (
    (is_background_checked = false AND bg_verified_by IS NULL AND bg_verified_at IS NULL)
    OR
    (is_background_checked = true AND bg_verified_by IS NOT NULL AND bg_verified_at IS NOT NULL)
  );

-- ----------------------------------------------------------------------------
-- 3. REVIEW PRE-MODERATION SCHEMA, DEFAULT FALSE & SAFE BACKFILL
-- ----------------------------------------------------------------------------

ALTER TABLE public.reviews
  ALTER COLUMN is_published SET DEFAULT false;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'pending'
    CHECK (moderation_status IN ('pending', 'approved', 'rejected', 'changes_requested')),
  ADD COLUMN IF NOT EXISTS moderated_by uuid
    REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS moderated_at timestamptz,
  ADD COLUMN IF NOT EXISTS moderation_notes text
    CHECK (moderation_notes IS NULL OR char_length(moderation_notes) <= 500);

-- Hold previously auto-published unmoderated reviews for Admin sign-off without
-- deleting or overwriting parent ratings or comments.
UPDATE public.reviews
SET
  is_published = false,
  moderation_status = 'pending',
  moderated_by = NULL,
  moderated_at = NULL
WHERE moderated_by IS NULL;

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS chk_reviews_publish_requires_admin;

ALTER TABLE public.reviews
  ADD CONSTRAINT chk_reviews_publish_requires_admin
  CHECK (
    is_published = false
    OR (
      is_published = true
      AND moderation_status = 'approved'
      AND moderated_by IS NOT NULL
      AND moderated_at IS NOT NULL
    )
  );

-- ----------------------------------------------------------------------------
-- 4. APPEND-ONLY ADMIN CONTENT MODERATION AUDIT LOG TABLE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.content_moderation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('center_description', 'caregiver', 'review')),
  target_id uuid NOT NULL,
  admin_user_id uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  decision text NOT NULL CHECK (char_length(btrim(decision)) BETWEEN 1 AND 80),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_moderation_logs_target
  ON public.content_moderation_logs (target_type, target_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_content_moderation_log_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only active administrators can record moderation logs'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL THEN
      NEW.admin_user_id := v_uid;
    END IF;
    NEW.decision := btrim(NEW.decision);
    NEW.created_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Content moderation logs are append-only';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_content_moderation_log_changes()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_content_moderation_logs_guard ON public.content_moderation_logs;
CREATE TRIGGER trg_content_moderation_logs_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.content_moderation_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_content_moderation_log_changes();

ALTER TABLE public.content_moderation_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.content_moderation_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.content_moderation_logs TO authenticated;

DROP POLICY IF EXISTS content_moderation_logs_select_policy ON public.content_moderation_logs;
CREATE POLICY content_moderation_logs_select_policy
  ON public.content_moderation_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS content_moderation_logs_insert_policy ON public.content_moderation_logs;
CREATE POLICY content_moderation_logs_insert_policy
  ON public.content_moderation_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    AND (admin_user_id IS NULL OR admin_user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS content_moderation_logs_deny_update_policy ON public.content_moderation_logs;
CREATE POLICY content_moderation_logs_deny_update_policy
  ON public.content_moderation_logs FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS content_moderation_logs_deny_delete_policy ON public.content_moderation_logs;
CREATE POLICY content_moderation_logs_deny_delete_policy
  ON public.content_moderation_logs FOR DELETE
  TO authenticated
  USING (false);

-- ----------------------------------------------------------------------------
-- 5. HARDENED MODERATION & PRIVACY TRIGGER FUNCTIONS
-- ----------------------------------------------------------------------------

-- 5.1 daycare_centers: preserve publish & capacity locks + enforce description
--     separation (providers cannot modify approved_description directly; edits
--     queue pending while keeping previously approved public text unchanged).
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
      NEW.approved_description := NULL;
      NEW.description_moderation_status := CASE
        WHEN NULLIF(btrim(COALESCE(NEW.description, '')), '') IS NULL THEN 'approved'
        ELSE 'pending'
      END;
      NEW.description_moderated_by := NULL;
      NEW.description_moderated_at := NULL;
      NEW.description_rejection_reason := NULL;
    END IF;
  ELSE
    IF NEW.provider_id IS DISTINCT FROM OLD.provider_id THEN
      RAISE EXCEPTION 'daycare_centers.provider_id is immutable';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'daycare_centers.created_at is immutable';
    END IF;

    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      IF NEW.approved_description IS DISTINCT FROM OLD.approved_description
         OR NEW.description_moderation_status IS DISTINCT FROM OLD.description_moderation_status
         OR NEW.description_moderated_by IS DISTINCT FROM OLD.description_moderated_by
         OR NEW.description_moderated_at IS DISTINCT FROM OLD.description_moderated_at
         OR NEW.description_rejection_reason IS DISTINCT FROM OLD.description_rejection_reason THEN
        RAISE EXCEPTION 'Unauthorized: only administrators can moderate public center descriptions'
          USING ERRCODE = '42501';
      END IF;

      IF NEW.description IS DISTINCT FROM OLD.description THEN
        IF NULLIF(btrim(COALESCE(NEW.description, '')), '') IS NULL THEN
          NEW.approved_description := NULL;
          NEW.description_moderation_status := 'approved';
        ELSE
          -- Keep previously approved public text unchanged until Admin approves update.
          NEW.approved_description := OLD.approved_description;
          NEW.description_moderation_status := 'pending';
        END IF;
        NEW.description_moderated_by := NULL;
        NEW.description_moderated_at := NULL;
        NEW.description_rejection_reason := NULL;
      END IF;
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

REVOKE ALL ON FUNCTION public.guard_daycare_center_publish()
  FROM PUBLIC, anon, authenticated;

-- 5.2 caregivers: enforce Admin proof on background checks + separate approved_bio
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
      NEW.bg_verified_by := NULL;
      NEW.bg_verified_at := NULL;
      NEW.approved_bio := NULL;
      NEW.bio_moderation_status := CASE
        WHEN NULLIF(btrim(COALESCE(NEW.bio, '')), '') IS NULL THEN 'approved'
        ELSE 'pending'
      END;
      NEW.bio_moderated_by := NULL;
      NEW.bio_moderated_at := NULL;
      NEW.bio_rejection_reason := NULL;
      NEW.created_at := now();
    ELSIF NEW.is_background_checked = true THEN
      NEW.bg_verified_by := COALESCE(NEW.bg_verified_by, v_uid);
      NEW.bg_verified_at := COALESCE(NEW.bg_verified_at, now());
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
    IF NEW.is_background_checked IS DISTINCT FROM OLD.is_background_checked
       OR NEW.bg_verified_by IS DISTINCT FROM OLD.bg_verified_by
       OR NEW.bg_verified_at IS DISTINCT FROM OLD.bg_verified_at
       OR NEW.approved_bio IS DISTINCT FROM OLD.approved_bio
       OR NEW.bio_moderation_status IS DISTINCT FROM OLD.bio_moderation_status
       OR NEW.bio_moderated_by IS DISTINCT FROM OLD.bio_moderated_by
       OR NEW.bio_moderated_at IS DISTINCT FROM OLD.bio_moderated_at
       OR NEW.bio_rejection_reason IS DISTINCT FROM OLD.bio_rejection_reason THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can modify background check or bio moderation state'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.bio IS DISTINCT FROM OLD.bio THEN
      IF NULLIF(btrim(COALESCE(NEW.bio, '')), '') IS NULL THEN
        NEW.approved_bio := NULL;
        NEW.bio_moderation_status := 'approved';
      ELSE
        -- Keep prior approved bio intact until Admin approves the edit.
        NEW.approved_bio := OLD.approved_bio;
        NEW.bio_moderation_status := 'pending';
      END IF;
      NEW.bio_moderated_by := NULL;
      NEW.bio_moderated_at := NULL;
      NEW.bio_rejection_reason := NULL;
    END IF;
  ELSIF NEW.is_background_checked IS DISTINCT FROM OLD.is_background_checked THEN
    IF NEW.is_background_checked = true THEN
      NEW.bg_verified_by := COALESCE(NEW.bg_verified_by, v_uid);
      NEW.bg_verified_at := COALESCE(NEW.bg_verified_at, now());
    ELSE
      NEW.bg_verified_by := NULL;
      NEW.bg_verified_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_caregiver_changes()
  FROM PUBLIC, anon, authenticated;

-- 5.3 reviews: default unpublished, lock parent self-publication, queue edits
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
      NEW.is_published := false;
      NEW.moderation_status := 'pending';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
      NEW.moderation_notes := NULL;
      NEW.created_at := now();
    ELSIF NEW.is_published = true THEN
      NEW.moderation_status := 'approved';
      NEW.moderated_by := COALESCE(NEW.moderated_by, v_uid);
      NEW.moderated_at := COALESCE(NEW.moderated_at, now());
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
    IF NEW.is_published IS DISTINCT FROM OLD.is_published
       AND NEW.is_published = true THEN
      RAISE EXCEPTION 'Unauthorized: reviews can only be published by an administrator'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.moderation_status IS DISTINCT FROM OLD.moderation_status
       OR NEW.moderated_by IS DISTINCT FROM OLD.moderated_by
       OR NEW.moderated_at IS DISTINCT FROM OLD.moderated_at
       OR NEW.moderation_notes IS DISTINCT FROM OLD.moderation_notes THEN
      RAISE EXCEPTION 'Unauthorized: review moderation metadata is restricted to administrators'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW.comment IS DISTINCT FROM OLD.comment THEN
      NEW.is_published := false;
      NEW.moderation_status := 'pending';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
      NEW.moderation_notes := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_review_changes()
  FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. ADMIN CONTENT MODERATION RPCs (SERVER-SIDE ROLE + AUDIT ENFORCEMENT)
-- ----------------------------------------------------------------------------

-- 6.1 Approve or reject a daycare centre's submitted description
CREATE OR REPLACE FUNCTION public.admin_moderate_center_description(
  p_center_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_clean_notes text := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_center public.daycare_centers%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected';
  END IF;

  IF v_clean_notes IS NOT NULL AND char_length(v_clean_notes) > 500 THEN
    RAISE EXCEPTION 'Moderation notes must be 500 characters or fewer';
  END IF;

  SELECT * INTO v_center
  FROM public.daycare_centers dc
  WHERE dc.id = p_center_id
  FOR UPDATE;

  IF v_center.id IS NULL THEN
    RAISE EXCEPTION 'Daycare centre not found';
  END IF;

  UPDATE public.daycare_centers
  SET
    approved_description = CASE
      WHEN v_clean_decision = 'approved'
        THEN NULLIF(btrim(COALESCE(description, '')), '')
      ELSE approved_description
    END,
    description_moderation_status = v_clean_decision,
    description_moderated_by = v_uid,
    description_moderated_at = now(),
    description_rejection_reason = CASE
      WHEN v_clean_decision = 'rejected' THEN v_clean_notes
      ELSE NULL
    END
  WHERE id = p_center_id;

  INSERT INTO public.content_moderation_logs (
    target_type, target_id, admin_user_id, decision, notes
  )
  VALUES (
    'center_description',
    p_center_id,
    v_uid,
    v_clean_decision,
    v_clean_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_center_description(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_center_description(uuid, text, text)
  TO authenticated;

-- 6.2 Moderate caregiver background verification, bio approval, and active state
CREATE OR REPLACE FUNCTION public.admin_moderate_caregiver(
  p_caregiver_id uuid,
  p_background_checked boolean DEFAULT NULL,
  p_bio_decision text DEFAULT NULL,
  p_is_active boolean DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_bio_decision text := NULLIF(lower(btrim(COALESCE(p_bio_decision, ''))), '');
  v_clean_notes text := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_cg public.caregivers%ROWTYPE;
  v_decision_summary text := '';
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean_bio_decision IS NOT NULL
     AND v_clean_bio_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Bio decision must be approved or rejected';
  END IF;

  IF v_clean_notes IS NOT NULL AND char_length(v_clean_notes) > 500 THEN
    RAISE EXCEPTION 'Moderation notes must be 500 characters or fewer';
  END IF;

  SELECT * INTO v_cg
  FROM public.caregivers cg
  WHERE cg.id = p_caregiver_id
  FOR UPDATE;

  IF v_cg.id IS NULL THEN
    RAISE EXCEPTION 'Caregiver not found';
  END IF;

  UPDATE public.caregivers
  SET
    is_background_checked = COALESCE(p_background_checked, is_background_checked),
    bg_verified_by = CASE
      WHEN p_background_checked IS TRUE THEN v_uid
      WHEN p_background_checked IS FALSE THEN NULL
      ELSE bg_verified_by
    END,
    bg_verified_at = CASE
      WHEN p_background_checked IS TRUE THEN now()
      WHEN p_background_checked IS FALSE THEN NULL
      ELSE bg_verified_at
    END,
    approved_bio = CASE
      WHEN v_clean_bio_decision = 'approved'
        THEN NULLIF(btrim(COALESCE(bio, '')), '')
      ELSE approved_bio
    END,
    bio_moderation_status = COALESCE(v_clean_bio_decision, bio_moderation_status),
    bio_moderated_by = CASE
      WHEN v_clean_bio_decision IS NOT NULL THEN v_uid
      ELSE bio_moderated_by
    END,
    bio_moderated_at = CASE
      WHEN v_clean_bio_decision IS NOT NULL THEN now()
      ELSE bio_moderated_at
    END,
    bio_rejection_reason = CASE
      WHEN v_clean_bio_decision = 'rejected' THEN v_clean_notes
      WHEN v_clean_bio_decision = 'approved' THEN NULL
      ELSE bio_rejection_reason
    END,
    is_active = COALESCE(p_is_active, is_active)
  WHERE id = p_caregiver_id;

  v_decision_summary := trim(both ',' FROM concat_ws(',',
    CASE WHEN p_background_checked IS NOT NULL THEN 'bg=' || p_background_checked::text END,
    CASE WHEN v_clean_bio_decision IS NOT NULL THEN 'bio=' || v_clean_bio_decision END,
    CASE WHEN p_is_active IS NOT NULL THEN 'active=' || p_is_active::text END
  ));
  IF v_decision_summary = '' THEN
    v_decision_summary := 'reviewed';
  END IF;

  INSERT INTO public.content_moderation_logs (
    target_type, target_id, admin_user_id, decision, notes
  )
  VALUES (
    'caregiver',
    p_caregiver_id,
    v_uid,
    v_decision_summary,
    v_clean_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_caregiver(uuid, boolean, text, boolean, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_caregiver(uuid, boolean, text, boolean, text)
  TO authenticated;

-- 6.3 Approve, reject, or request changes on a parent review
CREATE OR REPLACE FUNCTION public.admin_moderate_review(
  p_review_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_clean_notes text := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_rev public.reviews%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean_decision NOT IN ('approved', 'rejected', 'changes_requested') THEN
    RAISE EXCEPTION 'Decision must be approved, rejected, or changes_requested';
  END IF;

  IF v_clean_notes IS NOT NULL AND char_length(v_clean_notes) > 500 THEN
    RAISE EXCEPTION 'Moderation notes must be 500 characters or fewer';
  END IF;

  SELECT * INTO v_rev
  FROM public.reviews r
  WHERE r.id = p_review_id
  FOR UPDATE;

  IF v_rev.id IS NULL THEN
    RAISE EXCEPTION 'Review not found';
  END IF;

  UPDATE public.reviews
  SET
    is_published = (v_clean_decision = 'approved'),
    moderation_status = v_clean_decision,
    moderated_by = v_uid,
    moderated_at = now(),
    moderation_notes = CASE
      WHEN v_clean_decision = 'changes_requested' THEN v_clean_notes
      ELSE NULL
    END
  WHERE id = p_review_id;

  INSERT INTO public.content_moderation_logs (
    target_type, target_id, admin_user_id, decision, notes
  )
  VALUES (
    'review',
    p_review_id,
    v_uid,
    v_clean_decision,
    v_clean_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_review(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_review(uuid, text, text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. BASE TABLE PRIVILEGE HARDENING & TO AUTHENTICATED RLS POLICIES
-- ----------------------------------------------------------------------------

REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon;
REVOKE ALL ON public.daycare_centers FROM PUBLIC, anon;
REVOKE ALL ON public.caregivers FROM PUBLIC, anon;
REVOKE ALL ON public.pricing_plans FROM PUBLIC, anon;
REVOKE ALL ON public.availability_slots FROM PUBLIC, anon;
REVOKE ALL ON public.reviews FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daycare_centers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.caregivers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.availability_slots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

DROP POLICY IF EXISTS daycare_centers_select_policy ON public.daycare_centers;
DROP POLICY IF EXISTS daycare_centers_anon_select_policy ON public.daycare_centers;
DROP POLICY IF EXISTS daycare_centers_authenticated_select_policy ON public.daycare_centers;

CREATE POLICY daycare_centers_authenticated_select_policy
  ON public.daycare_centers FOR SELECT
  TO authenticated
  USING (
    public.owns_provider_profile(provider_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS caregivers_select_policy ON public.caregivers;
DROP POLICY IF EXISTS caregivers_anon_select_policy ON public.caregivers;
DROP POLICY IF EXISTS caregivers_authenticated_select_policy ON public.caregivers;

CREATE POLICY caregivers_authenticated_select_policy
  ON public.caregivers FOR SELECT
  TO authenticated
  USING (
    public.owns_center(center_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS pricing_plans_select_policy ON public.pricing_plans;
DROP POLICY IF EXISTS pricing_plans_anon_select_policy ON public.pricing_plans;
DROP POLICY IF EXISTS pricing_plans_authenticated_select_policy ON public.pricing_plans;

CREATE POLICY pricing_plans_authenticated_select_policy
  ON public.pricing_plans FOR SELECT
  TO authenticated
  USING (
    public.owns_center(center_id)
    OR public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.pricing_plan_id = pricing_plans.id
        AND b.parent_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.subscriptions s
      WHERE s.pricing_plan_id = pricing_plans.id
        AND s.parent_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS availability_slots_select_policy ON public.availability_slots;
DROP POLICY IF EXISTS availability_slots_anon_select_policy ON public.availability_slots;
DROP POLICY IF EXISTS availability_slots_authenticated_select_policy ON public.availability_slots;

CREATE POLICY availability_slots_authenticated_select_policy
  ON public.availability_slots FOR SELECT
  TO authenticated
  USING (
    public.owns_center(center_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS reviews_select_policy ON public.reviews;
DROP POLICY IF EXISTS reviews_anon_select_policy ON public.reviews;
DROP POLICY IF EXISTS reviews_authenticated_select_policy ON public.reviews;

CREATE POLICY reviews_authenticated_select_policy
  ON public.reviews FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    OR (
      public.owns_center(center_id)
      AND is_published = true
      AND moderation_status = 'approved'
      AND moderated_by IS NOT NULL
    )
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 8. DEDICATED SAFE PUBLIC CATALOG VIEWS (OPTION A + APPROVED CONTENT ONLY)
-- ----------------------------------------------------------------------------

-- 8.1 public_daycare_centers: exposes Admin-approved description ONLY
CREATE OR REPLACE VIEW public.public_daycare_centers
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  dc.id,
  dc.name,
  dc.slug,
  dc.approved_description AS description,
  dc.city,
  dc.state,
  dc.country,
  dc.is_24_7,
  dc.min_age_months,
  dc.max_age_months
FROM public.daycare_centers AS dc
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE dc.is_published = true
  AND pp.verification_status = 'approved';

-- 8.2 public_caregivers: requires active + Admin-verified BG check + exposes approved_bio ONLY
CREATE OR REPLACE VIEW public.public_caregivers
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  cg.id,
  cg.center_id,
  cg.display_name,
  cg.title,
  cg.approved_bio AS bio,
  cg.years_experience,
  cg.certifications,
  cg.languages
FROM public.caregivers AS cg
JOIN public.daycare_centers AS dc
  ON dc.id = cg.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE cg.is_active = true
  AND cg.is_background_checked = true
  AND cg.bg_verified_by IS NOT NULL
  AND cg.bg_verified_at IS NOT NULL
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- 8.3 public_pricing_plans
CREATE OR REPLACE VIEW public.public_pricing_plans
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  pl.id,
  pl.center_id,
  pl.name,
  pl.billing_unit,
  pl.price_cents,
  pl.currency,
  pl.age_group,
  pl.included_hours_per_month
FROM public.pricing_plans AS pl
JOIN public.daycare_centers AS dc
  ON dc.id = pl.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE pl.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- 8.4 public_availability_slots (boolean has_availability only; no raw capacity/counts)
CREATE OR REPLACE VIEW public.public_availability_slots
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  s.id,
  s.center_id,
  s.slot_type,
  s.starts_at,
  s.ends_at,
  (s.booked_count < s.capacity) AS has_availability
FROM public.availability_slots AS s
JOIN public.daycare_centers AS dc
  ON dc.id = s.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE s.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- 8.5 public_reviews: requires Admin approval + omits parent_id & booking_id
CREATE OR REPLACE VIEW public.public_reviews
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  r.id,
  r.center_id,
  r.rating,
  r.comment,
  r.created_at
FROM public.reviews AS r
JOIN public.daycare_centers AS dc
  ON dc.id = r.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE r.is_published = true
  AND r.moderation_status = 'approved'
  AND r.moderated_by IS NOT NULL
  AND r.moderated_at IS NOT NULL
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- ----------------------------------------------------------------------------
-- 9. PUBLIC VIEW GRANTS & HELPER FUNCTION EXECUTE HARDENING
-- ----------------------------------------------------------------------------

REVOKE ALL ON public.public_daycare_centers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_caregivers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_pricing_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_availability_slots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_reviews FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.public_daycare_centers TO anon, authenticated;
GRANT SELECT ON public.public_caregivers TO anon, authenticated;
GRANT SELECT ON public.public_pricing_plans TO anon, authenticated;
GRANT SELECT ON public.public_availability_slots TO anon, authenticated;
GRANT SELECT ON public.public_reviews TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.owns_provider_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_provider_profile(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.owns_center(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_center(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.has_provider_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_provider_profile() TO authenticated;

REVOKE ALL ON FUNCTION public.provider_has_active_child_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provider_has_active_child_booking(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_provider_verified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_provider_verified(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_center_publicly_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_center_publicly_visible(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. SCOPED PARENT RECORD CENTER LOOKUP (AVOIDS BASE-TABLE DRAFT EXPOSURE)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_parent_booking_centers(
  p_center_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  name text,
  city text,
  state text,
  address_line1 text,
  is_24_7 boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT
    dc.id,
    dc.name,
    dc.city,
    dc.state,
    CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.center_id = dc.id
          AND b.parent_id = v_uid
      ) THEN dc.address_line1
      ELSE NULL
    END AS address_line1,
    dc.is_24_7
  FROM public.daycare_centers dc
  WHERE (p_center_ids IS NULL OR dc.id = ANY(p_center_ids))
    AND (
      EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.center_id = dc.id
          AND b.parent_id = v_uid
      )
      OR EXISTS (
        SELECT 1
        FROM public.subscriptions s
        WHERE s.center_id = dc.id
          AND s.parent_id = v_uid
      )
      OR EXISTS (
        SELECT 1
        FROM public.payments p
        WHERE p.center_id = dc.id
          AND p.user_id = v_uid
      )
      OR EXISTS (
        SELECT 1
        FROM public.reviews r
        WHERE r.center_id = dc.id
          AND r.parent_id = v_uid
      )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_parent_booking_centers(uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_parent_booking_centers(uuid[])
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. DISTRIBUTED POSTGRES RATE-LIMIT TABLE & AUTHENTICATED QUOTA RPC (FIND-03)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_action_rate_limits (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 1 AND 64),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count >= 0),
  PRIMARY KEY (user_id, action)
);

ALTER TABLE public.user_action_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_action_rate_limits FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS user_action_rate_limits_deny_all_policy ON public.user_action_rate_limits;
CREATE POLICY user_action_rate_limits_deny_all_policy
  ON public.user_action_rate_limits FOR ALL
  TO authenticated
  USING (false)
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.consume_authenticated_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_action text := lower(btrim(COALESCE(p_action, '')));
  v_lock_key bigint;
  v_now timestamptz := now();
  v_row public.user_action_rate_limits%ROWTYPE;
  v_window_end timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_action NOT IN (
    'booking_create',
    'booking_cancel',
    'subscription_create',
    'demo_payment_attempt',
    'review_create',
    'provider_mutation',
    'admin_mutation',
    'reset_password',
    'verification_resend'
  ) THEN
    RAISE EXCEPTION 'Unsupported rate-limit action';
  END IF;

  IF p_limit < 1 OR p_limit > 500 OR p_window_seconds < 10 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'Invalid rate-limit window parameters';
  END IF;

  v_lock_key := ('x' || pg_catalog.substr(
    pg_catalog.md5('auth_rl:' || v_uid::text || ':' || v_action),
    1,
    16
  ))::bit(64)::bigint;
  PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

  SELECT * INTO v_row
  FROM public.user_action_rate_limits rl
  WHERE rl.user_id = v_uid
    AND rl.action = v_action
  FOR UPDATE;

  IF v_row.user_id IS NULL
     OR v_now >= (v_row.window_started_at + make_interval(secs => p_window_seconds)) THEN
    INSERT INTO public.user_action_rate_limits (user_id, action, window_started_at, attempt_count)
    VALUES (v_uid, v_action, v_now, 1)
    ON CONFLICT (user_id, action)
    DO UPDATE SET
      window_started_at = v_now,
      attempt_count = 1;

    RETURN QUERY SELECT true, GREATEST(p_limit - 1, 0), p_window_seconds;
    RETURN;
  END IF;

  v_window_end := v_row.window_started_at + make_interval(secs => p_window_seconds);

  IF v_row.attempt_count >= p_limit THEN
    RETURN QUERY SELECT
      false,
      0,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_window_end - v_now)))::integer);
    RETURN;
  END IF;

  UPDATE public.user_action_rate_limits
  SET attempt_count = v_row.attempt_count + 1
  WHERE user_id = v_uid
    AND action = v_action;

  RETURN QUERY SELECT
    true,
    GREATEST(p_limit - (v_row.attempt_count + 1), 0),
    GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_window_end - v_now)))::integer);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_authenticated_rate_limit(text, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_authenticated_rate_limit(text, integer, integer)
  TO authenticated;

-- Harden guard_payment_changes() with an atomic DB-level hourly payment attempt
-- ceiling (protects against direct RPC failed/cancelled record flooding).
CREATE OR REPLACE FUNCTION public.guard_payment_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_lock_key bigint;
  v_recent_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL THEN
      v_lock_key := ('x' || pg_catalog.substr(
        pg_catalog.md5('pay_rl:' || NEW.user_id::text),
        1,
        16
      ))::bit(64)::bigint;
      PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

      SELECT count(*)::integer INTO v_recent_count
      FROM public.payments p
      WHERE p.user_id = NEW.user_id
        AND p.created_at > (now() - interval '1 hour');

      IF v_recent_count >= 10 THEN
        RAISE EXCEPTION 'Too many demo payment attempts in the last hour. Please wait before trying again.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    NEW.payment_provider := 'demo';
    NEW.payment_mode := 'demo';
    NEW.payment_method := 'Demo Payment';
    NEW.idempotency_key := btrim(NEW.idempotency_key);
    NEW.created_at := now();
    NEW.updated_at := now();
    IF NEW.payment_status = 'successful' THEN
      NEW.paid_at := COALESCE(NEW.paid_at, now());
      NEW.failure_reason := NULL;
    ELSE
      NEW.paid_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Demo payment records are immutable after creation';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_payment_changes()
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
