-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED INCREMENTAL MIGRATION (DO NOT APPLY WITHOUT EXPLICIT APPROVAL)
-- Dependency Order: Apply AFTER:
--   1) 20261224020000_public_catalog_privacy_and_views_consolidated.sql
--   2) 20261224030000_privacy_consent_audit_and_rights.sql
--
-- Scope (Step 2 Modules 1-7):
--   1. Privacy-preserving Location Search RPC (distance + neighborhood grid only)
--   2. Day / Night / Emergency Service Modes & Slot Period Configuration
--   3. Parent Account Approval Workflow + Non-Disruptive Existing User Backfill
--   4. Booking Dispute Management System (Disputes, Messages, Audit Logs & RPCs)
--   5. Dynamic Service Categories & Non-Overlapping Age Groups
--   6. Safety Certification Workflow, Audit Logs & Verified-Only Public Summary
--   7. Admin KPI Analytics Aggregated RPC (Zero PII, Demo Payments Separated)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- MODULE 1: PRIVACY-PRESERVING LOCATION SEARCH & DISTANCE RPC
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_daycare_centers_location_lookup
  ON public.daycare_centers (is_published, city, state, postal_code)
  WHERE is_published = true;

CREATE OR REPLACE FUNCTION public.search_public_daycare_locations(
  p_search_lat numeric DEFAULT NULL,
  p_search_lng numeric DEFAULT NULL,
  p_radius_km integer DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_locality text DEFAULT NULL,
  p_postal_prefix text DEFAULT NULL
)
RETURNS TABLE (
  center_id uuid,
  postal_prefix text,
  has_coordinates boolean,
  approx_lat numeric,
  approx_lng numeric,
  approximate_km numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_city text := NULLIF(lower(btrim(COALESCE(p_city, ''))), '');
  v_locality text := NULLIF(lower(btrim(COALESCE(p_locality, ''))), '');
  v_postal text := NULLIF(lower(btrim(COALESCE(p_postal_prefix, ''))), '');
  v_has_origin boolean := (
    p_search_lat IS NOT NULL
    AND p_search_lng IS NOT NULL
    AND p_search_lat BETWEEN -90 AND 90
    AND p_search_lng BETWEEN -180 AND 180
  );
  v_radius numeric := CASE
    WHEN p_radius_km IS NOT NULL AND p_radius_km BETWEEN 1 AND 250 THEN p_radius_km::numeric
    ELSE NULL
  END;
BEGIN
  RETURN QUERY
  WITH base AS (
    SELECT
      dc.id,
      left(dc.postal_code, 3) AS pfx,
      (dc.latitude IS NOT NULL AND dc.longitude IS NOT NULL) AS has_coords,
      -- Mask exact GPS coordinates to a ~1.1 km neighborhood grid (2 decimal places)
      CASE WHEN dc.latitude IS NOT NULL THEN round(dc.latitude, 2) ELSE NULL END AS grid_lat,
      CASE WHEN dc.longitude IS NOT NULL THEN round(dc.longitude, 2) ELSE NULL END AS grid_lng,
      CASE
        WHEN v_has_origin AND dc.latitude IS NOT NULL AND dc.longitude IS NOT NULL THEN
          round(
            (
              6371.0 * acos(
                LEAST(1.0, GREATEST(-1.0,
                  cos(radians(p_search_lat::double precision))
                  * cos(radians(dc.latitude::double precision))
                  * cos(radians(dc.longitude::double precision) - radians(p_search_lng::double precision))
                  + sin(radians(p_search_lat::double precision))
                  * sin(radians(dc.latitude::double precision))
                ))
              )
            )::numeric,
            1
          )
        ELSE NULL
      END AS dist_km,
      dc.city,
      dc.state,
      dc.address_line2,
      dc.postal_code
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp
      ON pp.id = dc.provider_id
    WHERE dc.is_published = true
      AND pp.verification_status = 'approved'
      AND (v_city IS NULL OR lower(dc.city) = v_city)
      AND (
        v_locality IS NULL
        OR lower(dc.city) LIKE '%' || v_locality || '%'
        OR lower(dc.state) LIKE '%' || v_locality || '%'
        OR lower(COALESCE(dc.address_line2, '')) LIKE '%' || v_locality || '%'
      )
      AND (v_postal IS NULL OR lower(dc.postal_code) LIKE v_postal || '%')
  )
  SELECT
    b.id,
    b.pfx,
    b.has_coords,
    b.grid_lat,
    b.grid_lng,
    b.dist_km
  FROM base b
  WHERE v_radius IS NULL
     OR NOT v_has_origin
     OR (b.dist_km IS NOT NULL AND b.dist_km <= v_radius)
  ORDER BY b.dist_km ASC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.search_public_daycare_locations(numeric, numeric, integer, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_public_daycare_locations(numeric, numeric, integer, text, text, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- MODULE 2: DAY / NIGHT / EMERGENCY SERVICE MODES & TIMINGS
-- ----------------------------------------------------------------------------

ALTER TABLE public.daycare_centers
  ADD COLUMN IF NOT EXISTS offers_day_care boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS offers_night_care boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS offers_emergency_care boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS day_start_time time NOT NULL DEFAULT '07:00',
  ADD COLUMN IF NOT EXISTS day_end_time time NOT NULL DEFAULT '19:00',
  ADD COLUMN IF NOT EXISTS night_start_time time NOT NULL DEFAULT '19:00',
  ADD COLUMN IF NOT EXISTS night_end_time time NOT NULL DEFAULT '07:00',
  ADD COLUMN IF NOT EXISTS emergency_contact_note text
    CHECK (emergency_contact_note IS NULL OR char_length(emergency_contact_note) <= 200);

ALTER TABLE public.daycare_centers
  DROP CONSTRAINT IF EXISTS chk_daycare_emergency_config;

ALTER TABLE public.daycare_centers
  ADD CONSTRAINT chk_daycare_emergency_config
  CHECK (
    offers_emergency_care = false
    OR (
      (offers_day_care = true OR offers_night_care = true OR is_24_7 = true)
      AND (
        NULLIF(btrim(COALESCE(contact_phone, '')), '') IS NOT NULL
        OR NULLIF(btrim(COALESCE(emergency_contact_note, '')), '') IS NOT NULL
      )
    )
  );

ALTER TABLE public.availability_slots
  ADD COLUMN IF NOT EXISTS service_period text NOT NULL DEFAULT 'day'
    CHECK (service_period IN ('day', 'night', 'emergency', 'full_24_7'));

-- Preserve existing public_daycare_centers/public_availability_slots column contracts
-- while exposing explicit service modes & slot periods safely via companion views.
CREATE OR REPLACE VIEW public.public_daycare_services
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  dc.id AS center_id,
  dc.offers_day_care,
  dc.offers_night_care,
  dc.offers_emergency_care,
  dc.day_start_time,
  dc.day_end_time,
  dc.night_start_time,
  dc.night_end_time
FROM public.daycare_centers dc
JOIN public.provider_profiles pp ON pp.id = dc.provider_id
WHERE dc.is_published = true
  AND pp.verification_status = 'approved';

CREATE OR REPLACE VIEW public.public_slot_service_windows
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  s.id AS slot_id,
  s.center_id,
  s.service_period
FROM public.availability_slots s
JOIN public.daycare_centers dc ON dc.id = s.center_id
JOIN public.provider_profiles pp ON pp.id = dc.provider_id
WHERE s.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

REVOKE ALL ON public.public_daycare_services FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_daycare_services TO anon, authenticated;

REVOKE ALL ON public.public_slot_service_windows FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_slot_service_windows TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- MODULE 3: PARENT ACCOUNT APPROVAL WORKFLOW + SAFE BACKFILL
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS parent_approval_status text NOT NULL DEFAULT 'pending'
    CHECK (parent_approval_status IN ('pending', 'approved', 'rejected', 'suspended')),
  ADD COLUMN IF NOT EXISTS parent_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS parent_approved_by uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS parent_rejection_reason text
    CHECK (parent_rejection_reason IS NULL OR char_length(parent_rejection_reason) <= 500);

-- Non-disruptive backfill: approve existing Parent accounts created prior to this migration
-- so active families & existing booking test states are not unexpectedly interrupted.
UPDATE public.profiles
SET
  parent_approval_status = 'approved',
  parent_approved_at = COALESCE(parent_approved_at, now())
WHERE role = 'parent'
  AND parent_approval_status = 'pending'
  AND parent_approved_by IS NULL
  AND created_at < now();

CREATE INDEX IF NOT EXISTS idx_profiles_parent_approval_status
  ON public.profiles (role, parent_approval_status);

CREATE TABLE IF NOT EXISTS public.parent_approval_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  admin_user_id uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  previous_status text NOT NULL,
  new_status text NOT NULL CHECK (new_status IN ('pending', 'approved', 'rejected', 'suspended')),
  public_reason text CHECK (public_reason IS NULL OR char_length(public_reason) <= 500),
  internal_notes text CHECK (internal_notes IS NULL OR char_length(internal_notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parent_approval_logs_parent
  ON public.parent_approval_logs (parent_id, created_at DESC);

ALTER TABLE public.parent_approval_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.parent_approval_logs FROM PUBLIC, anon;
GRANT SELECT ON public.parent_approval_logs TO authenticated;

DROP POLICY IF EXISTS parent_approval_logs_select_policy ON public.parent_approval_logs;
CREATE POLICY parent_approval_logs_select_policy
  ON public.parent_approval_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS parent_approval_logs_deny_writes ON public.parent_approval_logs;
CREATE POLICY parent_approval_logs_deny_writes
  ON public.parent_approval_logs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.guard_parent_approval_log_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Parent approval audit logs are strictly append-only';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_parent_approval_log_immutable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_parent_approval_logs_immutable ON public.parent_approval_logs;
CREATE TRIGGER trg_parent_approval_logs_immutable
  BEFORE UPDATE OR DELETE ON public.parent_approval_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_parent_approval_log_immutable();

-- Prevent Parents/Providers from tampering with `parent_approval_status` fields directly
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
      RAISE EXCEPTION 'Unauthorized: role cannot be changed directly'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.parent_approval_status IS DISTINCT FROM OLD.parent_approval_status
       OR NEW.parent_approved_at IS DISTINCT FROM OLD.parent_approved_at
       OR NEW.parent_approved_by IS DISTINCT FROM OLD.parent_approved_by
       OR NEW.parent_rejection_reason IS DISTINCT FROM OLD.parent_rejection_reason THEN
      RAISE EXCEPTION 'Unauthorized: parent approval state can only be modified by an active administrator'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_update() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_approved_parent(p_parent_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = COALESCE(p_parent_id, (SELECT auth.uid()))
      AND p.role = 'parent'
      AND p.parent_approval_status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_approved_parent(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_parent(uuid) TO authenticated;

-- Enforce approved parent status before child creation, booking, or subscription
CREATE OR REPLACE FUNCTION public.guard_approved_parent_operation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_admin() THEN
    IF NOT public.is_approved_parent(COALESCE(NEW.parent_id, v_uid)) THEN
      RAISE EXCEPTION 'Parent account approval by an administrator is required before adding children, bookings, or subscriptions'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_approved_parent_operation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_children_require_approved_parent ON public.children;
CREATE TRIGGER trg_children_require_approved_parent
  BEFORE INSERT ON public.children
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_approved_parent_operation();

DROP TRIGGER IF EXISTS trg_bookings_require_approved_parent ON public.bookings;
CREATE TRIGGER trg_bookings_require_approved_parent
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_approved_parent_operation();

DROP TRIGGER IF EXISTS trg_subscriptions_require_approved_parent ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_require_approved_parent
  BEFORE INSERT ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_approved_parent_operation();

CREATE OR REPLACE FUNCTION public.admin_review_parent_account(
  p_parent_id uuid,
  p_new_status text,
  p_public_reason text DEFAULT NULL,
  p_internal_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_status text := lower(btrim(COALESCE(p_new_status, '')));
  v_pub_reason text := NULLIF(left(btrim(COALESCE(p_public_reason, '')), 500), '');
  v_int_notes text := NULLIF(left(btrim(COALESCE(p_internal_notes, '')), 500), '');
  v_profile public.profiles%ROWTYPE;
  v_notif_title text;
  v_notif_body text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('pending', 'approved', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Invalid parent approval status';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_parent_id
    AND p.role = 'parent'
  FOR UPDATE;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Parent account not found';
  END IF;

  UPDATE public.profiles
  SET
    parent_approval_status = v_status,
    parent_approved_by = v_uid,
    parent_approved_at = now(),
    parent_rejection_reason = CASE WHEN v_status IN ('rejected', 'suspended') THEN v_pub_reason ELSE NULL END,
    updated_at = now()
  WHERE id = p_parent_id;

  INSERT INTO public.parent_approval_logs (
    parent_id, admin_user_id, previous_status, new_status, public_reason, internal_notes
  )
  VALUES (
    p_parent_id, v_uid, v_profile.parent_approval_status, v_status, v_pub_reason, v_int_notes
  );

  -- Send generic user-facing notification; never copy internal_notes.
  IF v_status = 'approved' THEN
    v_notif_title := 'Parent account approved';
    v_notif_body := 'Your Little Steps parent account is approved. You can now add child profiles and request childcare bookings.';
  ELSIF v_status = 'rejected' THEN
    v_notif_title := 'Parent account review update';
    v_notif_body := COALESCE(v_pub_reason, 'Your parent account application could not be approved at this time. Please contact support.');
  ELSIF v_status = 'suspended' THEN
    v_notif_title := 'Parent account suspended';
    v_notif_body := COALESCE(v_pub_reason, 'Your parent account access has been temporarily suspended by an administrator.');
  ELSE
    v_notif_title := 'Parent account status reset to pending';
    v_notif_body := 'Your parent account has been returned to pending review.';
  END IF;

  INSERT INTO public.notifications (user_id, type, title, body)
  VALUES (p_parent_id, 'system', left(v_notif_title, 140), left(v_notif_body, 600));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_parent_account(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_parent_account(uuid, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- MODULE 4: BOOKING DISPUTE MANAGEMENT SYSTEM
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (
    category IN (
      'booking_issue',
      'service_quality',
      'attendance_issue',
      'refund_payment',
      'caregiver_concern',
      'safety_concern',
      'other'
    )
  ),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'opened' CHECK (
    status IN ('opened', 'under_review', 'waiting_for_response', 'resolved', 'rejected', 'closed')
  ),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 140),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 10 AND 2000),
  resolution_summary text CHECK (resolution_summary IS NULL OR char_length(resolution_summary) <= 1000),
  resolved_by uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_disputes_parent_id ON public.disputes (parent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_disputes_center_id ON public.disputes (center_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_disputes_status_priority ON public.disputes (status, priority, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dispute_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id uuid NOT NULL REFERENCES public.disputes(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('parent', 'provider', 'admin')),
  is_internal_admin_note boolean NOT NULL DEFAULT false,
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 1500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute ON public.dispute_messages (dispute_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.dispute_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id uuid NOT NULL REFERENCES public.disputes(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('parent', 'provider', 'admin')),
  previous_status text,
  new_status text NOT NULL,
  action_summary text NOT NULL CHECK (char_length(btrim(action_summary)) BETWEEN 2 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dispute_audit_logs_dispute ON public.dispute_audit_logs (dispute_id, created_at ASC);

ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.disputes, public.dispute_messages, public.dispute_audit_logs FROM PUBLIC, anon;
GRANT SELECT ON public.disputes, public.dispute_messages, public.dispute_audit_logs TO authenticated;

DROP POLICY IF EXISTS disputes_select_policy ON public.disputes;
CREATE POLICY disputes_select_policy
  ON public.disputes FOR SELECT
  TO authenticated
  USING (
    parent_id = (SELECT auth.uid())
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS disputes_deny_direct_write ON public.disputes;
CREATE POLICY disputes_deny_direct_write
  ON public.disputes FOR ALL
  TO authenticated
  USING (parent_id = (SELECT auth.uid()) OR public.owns_center(center_id) OR public.is_admin())
  WITH CHECK (false);

DROP POLICY IF EXISTS dispute_messages_select_policy ON public.dispute_messages;
CREATE POLICY dispute_messages_select_policy
  ON public.dispute_messages FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      is_internal_admin_note = false
      AND EXISTS (
        SELECT 1
        FROM public.disputes d
        WHERE d.id = dispute_messages.dispute_id
          AND (d.parent_id = (SELECT auth.uid()) OR public.owns_center(d.center_id))
      )
    )
  );

DROP POLICY IF EXISTS dispute_messages_deny_direct_write ON public.dispute_messages;
CREATE POLICY dispute_messages_deny_direct_write
  ON public.dispute_messages FOR ALL
  TO authenticated
  USING (
    public.is_admin()
    OR (
      is_internal_admin_note = false
      AND EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.id = dispute_messages.dispute_id
          AND (d.parent_id = (SELECT auth.uid()) OR public.owns_center(d.center_id))
      )
    )
  )
  WITH CHECK (false);

DROP POLICY IF EXISTS dispute_audit_logs_select_policy ON public.dispute_audit_logs;
CREATE POLICY dispute_audit_logs_select_policy
  ON public.dispute_audit_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS dispute_audit_logs_deny_writes ON public.dispute_audit_logs;
CREATE POLICY dispute_audit_logs_deny_writes
  ON public.dispute_audit_logs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.guard_dispute_audit_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Dispute audit logs are strictly append-only';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_dispute_audit_immutable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_dispute_audit_logs_immutable ON public.dispute_audit_logs;
CREATE TRIGGER trg_dispute_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.dispute_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_dispute_audit_immutable();

CREATE OR REPLACE FUNCTION public.create_booking_dispute(
  p_booking_id uuid,
  p_category text,
  p_subject text,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_cat text := lower(btrim(COALESCE(p_category, '')));
  v_subj text := NULLIF(btrim(COALESCE(p_subject, '')), '');
  v_desc text := NULLIF(btrim(COALESCE(p_description, '')), '');
  v_booking public.bookings%ROWTYPE;
  v_provider_uid uuid;
  v_priority text;
  v_dispute_id uuid;
BEGIN
  IF v_uid IS NULL OR public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: authenticated parent account required'
      USING ERRCODE = '42501';
  END IF;

  IF v_cat NOT IN ('booking_issue','service_quality','attendance_issue','refund_payment','caregiver_concern','safety_concern','other') THEN
    RAISE EXCEPTION 'Invalid dispute category';
  END IF;

  IF v_subj IS NULL OR char_length(v_subj) < 3 OR char_length(v_subj) > 140 THEN
    RAISE EXCEPTION 'Subject must be between 3 and 140 characters';
  END IF;

  IF v_desc IS NULL OR char_length(v_desc) < 10 OR char_length(v_desc) > 2000 THEN
    RAISE EXCEPTION 'Description must be between 10 and 2000 characters';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
    AND b.parent_id = v_uid;

  IF v_booking.id IS NULL THEN
    RAISE EXCEPTION 'Booking not found or access denied'
      USING ERRCODE = '42501';
  END IF;

  v_priority := CASE WHEN v_cat = 'safety_concern' THEN 'urgent' WHEN v_cat = 'caregiver_concern' THEN 'high' ELSE 'normal' END;

  INSERT INTO public.disputes (
    booking_id, parent_id, center_id, category, priority, status, subject, description
  )
  VALUES (
    v_booking.id, v_uid, v_booking.center_id, v_cat, v_priority, 'opened', v_subj, v_desc
  )
  RETURNING id INTO v_dispute_id;

  INSERT INTO public.dispute_messages (
    dispute_id, sender_id, sender_role, is_internal_admin_note, message
  )
  VALUES (
    v_dispute_id, v_uid, 'parent', false, left(v_desc, 1500)
  );

  INSERT INTO public.dispute_audit_logs (
    dispute_id, actor_id, actor_role, previous_status, new_status, action_summary
  )
  VALUES (
    v_dispute_id, v_uid, 'parent', NULL, 'opened', 'Parent opened booking dispute (' || v_cat || ', priority=' || v_priority || ')'
  );

  SELECT pp.user_id INTO v_provider_uid
  FROM public.daycare_centers dc
  JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = v_booking.center_id;

  IF v_provider_uid IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
    VALUES (
      v_provider_uid,
      'system',
      CASE WHEN v_priority = 'urgent' THEN 'High-priority booking dispute opened' ELSE 'New booking dispute opened' END,
      left('A parent opened a dispute regarding booking ' || left(v_booking.id::text, 8) || ': ' || v_subj, 600),
      v_booking.id,
      v_booking.center_id
    );
  END IF;

  RETURN v_dispute_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_dispute(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_dispute(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.post_dispute_message(
  p_dispute_id uuid,
  p_message text,
  p_is_internal_admin_note boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_msg text := NULLIF(btrim(COALESCE(p_message, '')), '');
  v_dispute public.disputes%ROWTYPE;
  v_role text;
  v_provider_uid uuid;
  v_is_internal boolean;
  v_msg_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_msg IS NULL OR char_length(v_msg) > 1500 THEN
    RAISE EXCEPTION 'Message must be 1 to 1500 characters';
  END IF;

  SELECT * INTO v_dispute
  FROM public.disputes d
  WHERE d.id = p_dispute_id
  FOR UPDATE;

  IF v_dispute.id IS NULL THEN
    RAISE EXCEPTION 'Dispute not found';
  END IF;

  IF public.is_admin() THEN
    v_role := 'admin';
  ELSIF v_dispute.parent_id = v_uid THEN
    v_role := 'parent';
  ELSIF public.owns_center(v_dispute.center_id) THEN
    v_role := 'provider';
  ELSE
    RAISE EXCEPTION 'Unauthorized: access to this dispute is denied'
      USING ERRCODE = '42501';
  END IF;

  IF v_role <> 'admin' AND v_dispute.status IN ('resolved', 'rejected', 'closed') THEN
    RAISE EXCEPTION 'Dispute is already finalized and locked against further messages';
  END IF;

  v_is_internal := (v_role = 'admin' AND p_is_internal_admin_note = true);

  INSERT INTO public.dispute_messages (
    dispute_id, sender_id, sender_role, is_internal_admin_note, message
  )
  VALUES (
    p_dispute_id, v_uid, v_role, v_is_internal, v_msg
  )
  RETURNING id INTO v_msg_id;

  UPDATE public.disputes SET updated_at = now() WHERE id = p_dispute_id;

  INSERT INTO public.dispute_audit_logs (
    dispute_id, actor_id, actor_role, previous_status, new_status, action_summary
  )
  VALUES (
    p_dispute_id,
    v_uid,
    v_role,
    v_dispute.status,
    v_dispute.status,
    CASE WHEN v_is_internal THEN 'Admin added private internal note' ELSE v_role || ' posted a response' END
  );

  IF NOT v_is_internal THEN
    SELECT pp.user_id INTO v_provider_uid
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE dc.id = v_dispute.center_id;

    IF v_role IN ('provider', 'admin') THEN
      INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
      VALUES (
        v_dispute.parent_id,
        'system',
        'Dispute update received',
        left('There is a new update on dispute "' || v_dispute.subject || '".', 600),
        v_dispute.booking_id,
        v_dispute.center_id
      );
    END IF;
    IF v_role IN ('parent', 'admin') AND v_provider_uid IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
      VALUES (
        v_provider_uid,
        'system',
        'Dispute update received',
        left('There is a new update on dispute "' || v_dispute.subject || '".', 600),
        v_dispute.booking_id,
        v_dispute.center_id
      );
    END IF;
  END IF;

  RETURN v_msg_id;
END;
$$;

REVOKE ALL ON FUNCTION public.post_dispute_message(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_dispute_message(uuid, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_transition_dispute(
  p_dispute_id uuid,
  p_new_status text,
  p_priority text DEFAULT NULL,
  p_resolution_summary text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_status text := lower(btrim(COALESCE(p_new_status, '')));
  v_prio text := NULLIF(lower(btrim(COALESCE(p_priority, ''))), '');
  v_summary text := NULLIF(left(btrim(COALESCE(p_resolution_summary, '')), 1000), '');
  v_dispute public.disputes%ROWTYPE;
  v_provider_uid uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('opened', 'under_review', 'waiting_for_response', 'resolved', 'rejected', 'closed') THEN
    RAISE EXCEPTION 'Invalid dispute status';
  END IF;

  IF v_prio IS NOT NULL AND v_prio NOT IN ('normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid dispute priority';
  END IF;

  SELECT * INTO v_dispute
  FROM public.disputes d
  WHERE d.id = p_dispute_id
  FOR UPDATE;

  IF v_dispute.id IS NULL THEN
    RAISE EXCEPTION 'Dispute not found';
  END IF;

  IF v_dispute.status = 'closed' AND v_status <> 'closed' THEN
    RAISE EXCEPTION 'Closed disputes cannot be reopened via standard workflow';
  END IF;

  UPDATE public.disputes
  SET
    status = v_status,
    priority = COALESCE(v_prio, priority),
    resolution_summary = COALESCE(v_summary, resolution_summary),
    resolved_by = CASE WHEN v_status IN ('resolved', 'rejected', 'closed') THEN v_uid ELSE resolved_by END,
    resolved_at = CASE WHEN v_status IN ('resolved', 'rejected', 'closed') THEN COALESCE(resolved_at, now()) ELSE NULL END,
    updated_at = now()
  WHERE id = p_dispute_id;

  INSERT INTO public.dispute_audit_logs (
    dispute_id, actor_id, actor_role, previous_status, new_status, action_summary
  )
  VALUES (
    p_dispute_id,
    v_uid,
    'admin',
    v_dispute.status,
    v_status,
    left('Admin transitioned dispute to ' || v_status || COALESCE(': ' || v_summary, ''), 300)
  );

  IF v_status IS DISTINCT FROM v_dispute.status THEN
    SELECT pp.user_id INTO v_provider_uid
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE dc.id = v_dispute.center_id;

    INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
    VALUES (
      v_dispute.parent_id,
      'system',
      left('Dispute marked ' || replace(v_status, '_', ' '), 140),
      left('Administrator updated your dispute "' || v_dispute.subject || '".', 600),
      v_dispute.booking_id,
      v_dispute.center_id
    );

    IF v_provider_uid IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
      VALUES (
        v_provider_uid,
        'system',
        left('Dispute marked ' || replace(v_status, '_', ' '), 140),
        left('Administrator updated dispute "' || v_dispute.subject || '".', 600),
        v_dispute.booking_id,
        v_dispute.center_id
      );
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_transition_dispute(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_transition_dispute(uuid, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- MODULE 5: DYNAMIC SERVICE CATEGORIES & AGE GROUPS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 60),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description text CHECK (description IS NULL OR char_length(description) <= 300),
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.age_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9_]+$' AND char_length(slug) BETWEEN 2 AND 60),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  min_age_months integer NOT NULL CHECK (min_age_months >= 0 AND min_age_months <= 216),
  max_age_months integer NOT NULL CHECK (max_age_months >= min_age_months AND max_age_months <= 216),
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.guard_age_group_ranges()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.is_active = true THEN
    IF EXISTS (
      SELECT 1
      FROM public.age_groups ag
      WHERE ag.id IS DISTINCT FROM NEW.id
        AND ag.is_active = true
        AND ag.min_age_months <= NEW.max_age_months
        AND NEW.min_age_months <= ag.max_age_months
    ) THEN
      RAISE EXCEPTION 'Active age group range (%-% months) overlaps an existing active age group', NEW.min_age_months, NEW.max_age_months;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_age_group_ranges() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_age_groups_no_overlap ON public.age_groups;
CREATE TRIGGER trg_age_groups_no_overlap
  BEFORE INSERT OR UPDATE ON public.age_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_age_group_ranges();

CREATE TABLE IF NOT EXISTS public.daycare_center_categories (
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.service_categories(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (center_id, category_id)
);

CREATE TABLE IF NOT EXISTS public.daycare_center_age_groups (
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  age_group_id uuid NOT NULL REFERENCES public.age_groups(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (center_id, age_group_id)
);

-- Seed baseline categories & age groups cleanly
INSERT INTO public.service_categories (slug, name, description, is_active, display_order)
VALUES
  ('daycare', 'Daycare', 'Structured daytime early care and supervised play windows.', true, 1),
  ('creche', 'Crèche', 'Safe infant and toddler daytime care.', true, 2),
  ('babysitting', 'Babysitting', 'Flexible short-duration hourly care.', true, 3),
  ('night-care', 'Night Care', 'Extended evening and overnight childcare.', true, 4),
  ('emergency-care', 'Emergency Care', 'Urgent short-notice childcare offered by eligible centers.', true, 5)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.age_groups (slug, name, min_age_months, max_age_months, is_active, display_order)
VALUES
  ('infant', 'Infant', 0, 11, true, 1),
  ('toddler', 'Toddler', 12, 35, true, 2),
  ('preschool', 'Preschool', 36, 59, true, 3),
  ('school_age', 'School Age', 60, 144, true, 4)
ON CONFLICT (slug) DO NOTHING;

-- Backfill existing daycare_centers safely without deleting anything
INSERT INTO public.daycare_center_categories (center_id, category_id)
SELECT dc.id, sc.id
FROM public.daycare_centers dc
CROSS JOIN public.service_categories sc
WHERE sc.slug = 'daycare'
ON CONFLICT DO NOTHING;

INSERT INTO public.daycare_center_age_groups (center_id, age_group_id)
SELECT dc.id, ag.id
FROM public.daycare_centers dc
JOIN public.age_groups ag
  ON ag.min_age_months <= dc.max_age_months
 AND dc.min_age_months <= ag.max_age_months
ON CONFLICT DO NOTHING;

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.age_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daycare_center_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daycare_center_age_groups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.service_categories, public.age_groups, public.daycare_center_categories, public.daycare_center_age_groups FROM PUBLIC, anon;
GRANT SELECT ON public.service_categories, public.age_groups TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.daycare_center_categories, public.daycare_center_age_groups TO authenticated;

DROP POLICY IF EXISTS service_categories_select_policy ON public.service_categories;
CREATE POLICY service_categories_select_policy
  ON public.service_categories FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS age_groups_select_policy ON public.age_groups;
CREATE POLICY age_groups_select_policy
  ON public.age_groups FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS center_categories_select_policy ON public.daycare_center_categories;
CREATE POLICY center_categories_select_policy
  ON public.daycare_center_categories FOR SELECT TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin());

DROP POLICY IF EXISTS center_categories_write_policy ON public.daycare_center_categories;
CREATE POLICY center_categories_write_policy
  ON public.daycare_center_categories FOR ALL TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin())
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

DROP POLICY IF EXISTS center_age_groups_select_policy ON public.daycare_center_age_groups;
CREATE POLICY center_age_groups_select_policy
  ON public.daycare_center_age_groups FOR SELECT TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin());

DROP POLICY IF EXISTS center_age_groups_write_policy ON public.daycare_center_age_groups;
CREATE POLICY center_age_groups_write_policy
  ON public.daycare_center_age_groups FOR ALL TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin())
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

-- Safe Public Views for Active Categories, Age Groups & Published Center Mappings
CREATE OR REPLACE VIEW public.public_service_categories
WITH (security_barrier = true, security_invoker = false)
AS
SELECT id, slug, name, description, display_order
FROM public.service_categories
WHERE is_active = true
ORDER BY display_order ASC, name ASC;

CREATE OR REPLACE VIEW public.public_age_groups
WITH (security_barrier = true, security_invoker = false)
AS
SELECT id, slug, name, min_age_months, max_age_months, display_order
FROM public.age_groups
WHERE is_active = true
ORDER BY display_order ASC, min_age_months ASC;

CREATE OR REPLACE VIEW public.public_center_categories
WITH (security_barrier = true, security_invoker = false)
AS
SELECT dcc.center_id, sc.id AS category_id, sc.slug, sc.name
FROM public.daycare_center_categories dcc
JOIN public.service_categories sc ON sc.id = dcc.category_id
JOIN public.daycare_centers dc ON dc.id = dcc.center_id
JOIN public.provider_profiles pp ON pp.id = dc.provider_id
WHERE sc.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

CREATE OR REPLACE VIEW public.public_center_age_groups
WITH (security_barrier = true, security_invoker = false)
AS
SELECT dcag.center_id, ag.id AS age_group_id, ag.slug, ag.name, ag.min_age_months, ag.max_age_months
FROM public.daycare_center_age_groups dcag
JOIN public.age_groups ag ON ag.id = dcag.age_group_id
JOIN public.daycare_centers dc ON dc.id = dcag.center_id
JOIN public.provider_profiles pp ON pp.id = dc.provider_id
WHERE ag.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

REVOKE ALL ON public.public_service_categories, public.public_age_groups, public.public_center_categories, public.public_center_age_groups FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_service_categories, public.public_age_groups, public.public_center_categories, public.public_center_age_groups TO anon, authenticated;

-- Admin Taxonomy Management RPCs
CREATE OR REPLACE FUNCTION public.admin_upsert_service_category(
  p_id uuid DEFAULT NULL,
  p_slug text DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_is_active boolean DEFAULT true,
  p_display_order integer DEFAULT 0
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.service_categories
    SET
      name = COALESCE(NULLIF(btrim(p_name), ''), name),
      description = CASE WHEN p_description IS NOT NULL THEN NULLIF(btrim(p_description), '') ELSE description END,
      is_active = COALESCE(p_is_active, is_active),
      display_order = COALESCE(p_display_order, display_order),
      updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.service_categories (slug, name, description, is_active, display_order)
    VALUES (
      lower(btrim(p_slug)),
      btrim(p_name),
      NULLIF(btrim(COALESCE(p_description, '')), ''),
      COALESCE(p_is_active, true),
      COALESCE(p_display_order, 0)
    )
    RETURNING id INTO v_id;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_category(uuid, text, text, text, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_category(uuid, text, text, text, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_age_group(
  p_id uuid DEFAULT NULL,
  p_slug text DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_min_age_months integer DEFAULT 0,
  p_max_age_months integer DEFAULT 12,
  p_is_active boolean DEFAULT true,
  p_display_order integer DEFAULT 0
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.age_groups
    SET
      name = COALESCE(NULLIF(btrim(p_name), ''), name),
      min_age_months = COALESCE(p_min_age_months, min_age_months),
      max_age_months = COALESCE(p_max_age_months, max_age_months),
      is_active = COALESCE(p_is_active, is_active),
      display_order = COALESCE(p_display_order, display_order),
      updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.age_groups (slug, name, min_age_months, max_age_months, is_active, display_order)
    VALUES (
      lower(btrim(p_slug)),
      btrim(p_name),
      p_min_age_months,
      p_max_age_months,
      COALESCE(p_is_active, true),
      COALESCE(p_display_order, 0)
    )
    RETURNING id INTO v_id;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_age_group(uuid, text, text, integer, integer, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_age_group(uuid, text, text, integer, integer, boolean, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- MODULE 6: SAFETY CERTIFICATION & DOCUMENT VERIFICATION
-- ----------------------------------------------------------------------------

ALTER TABLE public.provider_documents
  ADD COLUMN IF NOT EXISTS certification_category text NOT NULL DEFAULT 'other'
    CHECK (certification_category IN (
      'business_registration',
      'childcare_license',
      'safety_certification',
      'fire_safety',
      'caregiver_qualification',
      'training_certificate',
      'other'
    )),
  ADD COLUMN IF NOT EXISTS document_number text CHECK (document_number IS NULL OR char_length(document_number) <= 80),
  ADD COLUMN IF NOT EXISTS issuing_authority text CHECK (issuing_authority IS NULL OR char_length(issuing_authority) <= 150),
  ADD COLUMN IF NOT EXISTS issued_at date,
  ADD COLUMN IF NOT EXISTS certification_status text NOT NULL DEFAULT 'pending'
    CHECK (certification_status IN (
      'pending',
      'under_review',
      'verified',
      'rejected',
      'expired',
      'resubmission_required'
    ));

-- Non-destructive legacy alignment
UPDATE public.provider_documents
SET
  certification_category = CASE document_type
    WHEN 'childcare_license' THEN 'childcare_license'
    WHEN 'safety_inspection' THEN 'safety_certification'
    WHEN 'first_aid_certification' THEN 'training_certificate'
    ELSE 'other'
  END,
  certification_status = CASE
    WHEN expires_at IS NOT NULL AND expires_at <= CURRENT_DATE THEN 'expired'
    WHEN verification_status = 'approved' THEN 'verified'
    WHEN verification_status = 'under_review' THEN 'under_review'
    WHEN verification_status = 'rejected' THEN 'rejected'
    ELSE 'pending'
  END
WHERE certification_status = 'pending';

CREATE TABLE IF NOT EXISTS public.document_verification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.provider_documents(id) ON DELETE CASCADE,
  admin_user_id uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  previous_status text NOT NULL,
  new_status text NOT NULL,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doc_verification_logs_doc ON public.document_verification_logs (document_id, created_at DESC);

ALTER TABLE public.document_verification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_verification_logs FROM PUBLIC, anon;
GRANT SELECT ON public.document_verification_logs TO authenticated;

DROP POLICY IF EXISTS doc_verif_logs_select_policy ON public.document_verification_logs;
CREATE POLICY doc_verif_logs_select_policy
  ON public.document_verification_logs FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.provider_documents pd
      WHERE pd.id = document_verification_logs.document_id
        AND public.owns_provider_profile(pd.provider_id)
    )
  );

DROP POLICY IF EXISTS doc_verif_logs_deny_write ON public.document_verification_logs;
CREATE POLICY doc_verif_logs_deny_write
  ON public.document_verification_logs FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.guard_provider_document_cert_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF TG_OP = 'INSERT' THEN
      NEW.verification_status := 'pending';
      NEW.certification_status := 'pending';
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
      NEW.reviewer_notes := NULL;
    ELSE
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
         OR NEW.certification_status IS DISTINCT FROM OLD.certification_status
         OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
         OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
         OR NEW.reviewer_notes IS DISTINCT FROM OLD.reviewer_notes THEN
        IF NEW.certification_status = 'verified' OR NEW.verification_status = 'approved' THEN
          RAISE EXCEPTION 'Unauthorized: providers cannot self-approve certifications'
            USING ERRCODE = '42501';
        END IF;
        -- Replacement resets status cleanly to pending review
        NEW.verification_status := 'pending';
        NEW.certification_status := 'pending';
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
        NEW.reviewer_notes := NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_provider_document_cert_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_provider_documents_cert_guard ON public.provider_documents;
CREATE TRIGGER trg_provider_documents_cert_guard
  BEFORE INSERT OR UPDATE ON public.provider_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_provider_document_cert_changes();

CREATE OR REPLACE FUNCTION public.admin_review_certification(
  p_document_id uuid,
  p_new_cert_status text,
  p_notes text DEFAULT NULL,
  p_expires_at date DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_cert_status text := lower(btrim(COALESCE(p_new_cert_status, '')));
  v_notes text := NULLIF(left(btrim(COALESCE(p_notes, '')), 500), '');
  v_doc public.provider_documents%ROWTYPE;
  v_verif_status public.verification_status;
  v_provider_uid uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_cert_status NOT IN ('pending', 'under_review', 'verified', 'rejected', 'expired', 'resubmission_required') THEN
    RAISE EXCEPTION 'Invalid certification status';
  END IF;

  SELECT * INTO v_doc
  FROM public.provider_documents pd
  WHERE pd.id = p_document_id
  FOR UPDATE;

  IF v_doc.id IS NULL THEN
    RAISE EXCEPTION 'Document not found';
  END IF;

  v_verif_status := CASE v_cert_status
    WHEN 'verified' THEN 'approved'::public.verification_status
    WHEN 'under_review' THEN 'under_review'::public.verification_status
    WHEN 'rejected' THEN 'rejected'::public.verification_status
    WHEN 'resubmission_required' THEN 'rejected'::public.verification_status
    WHEN 'expired' THEN 'pending'::public.verification_status
    ELSE 'pending'::public.verification_status
  END;

  UPDATE public.provider_documents
  SET
    certification_status = v_cert_status,
    verification_status = v_verif_status,
    reviewed_by = v_uid,
    reviewed_at = now(),
    reviewer_notes = v_notes,
    expires_at = COALESCE(p_expires_at, expires_at),
    updated_at = now()
  WHERE id = p_document_id;

  INSERT INTO public.document_verification_logs (
    document_id, admin_user_id, previous_status, new_status, notes
  )
  VALUES (
    p_document_id, v_uid, v_doc.certification_status, v_cert_status, v_notes
  );

  SELECT pp.user_id INTO v_provider_uid
  FROM public.provider_profiles pp WHERE pp.id = v_doc.provider_id;

  IF v_provider_uid IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, related_center_id)
    VALUES (
      v_provider_uid,
      'document_reviewed',
      left('Certification updated: ' || replace(v_cert_status, '_', ' '), 140),
      left('Administrator updated your verification document status to ' || replace(v_cert_status, '_', ' ') || '.', 600),
      v_doc.center_id
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_certification(uuid, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_certification(uuid, text, text, date) TO authenticated;

-- Public verified certification summary (NEVER exposes raw files, gov IDs, doc numbers, or expired certs)
CREATE OR REPLACE VIEW public.public_center_certifications
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  pd.id,
  pd.center_id,
  pd.certification_category,
  pd.issuing_authority,
  pd.reviewed_at AS verified_at,
  pd.expires_at
FROM public.provider_documents pd
JOIN public.daycare_centers dc ON dc.id = pd.center_id
JOIN public.provider_profiles pp ON pp.id = dc.provider_id
WHERE pd.center_id IS NOT NULL
  AND pd.certification_status = 'verified'
  AND pd.verification_status = 'approved'
  AND pd.reviewed_by IS NOT NULL
  AND pd.document_type NOT IN ('government_id', 'background_check')
  AND (pd.expires_at IS NULL OR pd.expires_at > CURRENT_DATE)
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

REVOKE ALL ON public.public_center_certifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_center_certifications TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- MODULE 7: ADMIN ANALYTICS & KPI AGGREGATED RPC (ZERO PII)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_admin_kpi_analytics(
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL,
  p_city text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_end date := COALESCE(p_end_date, CURRENT_DATE);
  v_start date := COALESCE(p_start_date, (COALESCE(p_end_date, CURRENT_DATE) - interval '90 days')::date);
  v_start_ts timestamptz;
  v_end_ts timestamptz;
  v_city text := NULLIF(lower(btrim(COALESCE(p_city, ''))), '');
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active administrator privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF v_end < v_start THEN
    RAISE EXCEPTION 'End date must not precede start date';
  END IF;

  IF (v_end - v_start) > 366 THEN
    v_start := (v_end - interval '366 days')::date;
  END IF;

  v_start_ts := v_start::timestamptz;
  v_end_ts := (v_end + 1)::timestamptz;

  SELECT jsonb_build_object(
    'window', jsonb_build_object('startDate', v_start, 'endDate', v_end, 'cityFilter', v_city),
    'users', jsonb_build_object(
      'totalParents', (SELECT count(*) FROM public.profiles WHERE role = 'parent' AND is_anonymized = false),
      'totalProviders', (SELECT count(*) FROM public.profiles WHERE role = 'provider' AND is_anonymized = false),
      'totalRegistered', (SELECT count(*) FROM public.profiles WHERE is_anonymized = false),
      'approvedParents', (SELECT count(*) FROM public.profiles WHERE role = 'parent' AND parent_approval_status = 'approved' AND is_anonymized = false),
      'pendingParents', (SELECT count(*) FROM public.profiles WHERE role = 'parent' AND parent_approval_status = 'pending' AND is_anonymized = false),
      'periodNewParents', (SELECT count(*) FROM public.profiles WHERE role = 'parent' AND created_at >= v_start_ts AND created_at < v_end_ts),
      'periodNewProviders', (SELECT count(*) FROM public.profiles WHERE role = 'provider' AND created_at >= v_start_ts AND created_at < v_end_ts)
    ),
    'providers', jsonb_build_object(
      'verified', (SELECT count(*) FROM public.provider_profiles WHERE verification_status = 'approved'),
      'pending', (SELECT count(*) FROM public.provider_profiles WHERE verification_status IN ('pending', 'under_review')),
      'rejected', (SELECT count(*) FROM public.provider_profiles WHERE verification_status IN ('rejected', 'suspended')),
      'periodApplications', (SELECT count(*) FROM public.provider_profiles WHERE created_at >= v_start_ts AND created_at < v_end_ts)
    ),
    'centers', jsonb_build_object(
      'published', (SELECT count(*) FROM public.daycare_centers dc WHERE dc.is_published = true AND (v_city IS NULL OR lower(dc.city) = v_city)),
      'pending', (SELECT count(*) FROM public.daycare_centers dc WHERE dc.is_published = false AND (v_city IS NULL OR lower(dc.city) = v_city)),
      'total', (SELECT count(*) FROM public.daycare_centers dc WHERE (v_city IS NULL OR lower(dc.city) = v_city)),
      'cityDistribution', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('city', c.city, 'total', c.cnt, 'published', c.pub_cnt) ORDER BY c.cnt DESC)
        FROM (
          SELECT dc.city, count(*)::integer AS cnt, count(*) FILTER (WHERE dc.is_published = true)::integer AS pub_cnt
          FROM public.daycare_centers dc
          WHERE v_city IS NULL OR lower(dc.city) = v_city
          GROUP BY dc.city
          LIMIT 25
        ) c
      ), '[]'::jsonb)
    ),
    'bookings', (
      SELECT jsonb_build_object(
        'totalInPeriod', count(*),
        'requested', count(*) FILTER (WHERE b.status = 'requested'),
        'accepted', count(*) FILTER (WHERE b.status = 'accepted'),
        'completed', count(*) FILTER (WHERE b.status = 'completed'),
        'rejected', count(*) FILTER (WHERE b.status = 'rejected'),
        'cancelled', count(*) FILTER (WHERE b.status = 'cancelled'),
        'conversionRatePercent', COALESCE(
          round((count(*) FILTER (WHERE b.status IN ('accepted', 'completed'))::numeric / NULLIF(count(*), 0)::numeric) * 100, 1),
          0
        )
      )
      FROM public.bookings b
      JOIN public.daycare_centers dc ON dc.id = b.center_id
      WHERE b.created_at >= v_start_ts AND b.created_at < v_end_ts
        AND (v_city IS NULL OR lower(dc.city) = v_city)
    ),
    'subscriptions', jsonb_build_object(
      'activeSubscriptions', (
        SELECT count(*)
        FROM public.subscriptions s
        JOIN public.daycare_centers dc ON dc.id = s.center_id
        WHERE s.status = 'active' AND (v_city IS NULL OR lower(dc.city) = v_city)
      ),
      'adoptionRatePercent', COALESCE((
        SELECT round(
          (
            count(DISTINCT s.parent_id) FILTER (WHERE s.status = 'active')::numeric
            / NULLIF((SELECT count(*) FROM public.profiles p WHERE p.role = 'parent' AND p.parent_approval_status = 'approved' AND p.is_anonymized = false), 0)::numeric
          ) * 100,
          1
        )
        FROM public.subscriptions s
      ), 0)
    ),
    'utilization', (
      SELECT jsonb_build_object(
        'totalCapacity', COALESCE(sum(sl.capacity), 0),
        'totalBooked', COALESCE(sum(sl.booked_count), 0),
        'averageUtilizationPercent', COALESCE(
          round((sum(sl.booked_count)::numeric / NULLIF(sum(sl.capacity), 0)::numeric) * 100, 1),
          0
        )
      )
      FROM public.availability_slots sl
      JOIN public.daycare_centers dc ON dc.id = sl.center_id
      WHERE sl.is_active = true
        AND sl.starts_at >= v_start_ts AND sl.starts_at < v_end_ts
        AND (v_city IS NULL OR lower(dc.city) = v_city)
    ),
    'satisfaction', (
      SELECT jsonb_build_object(
        'publishedReviews', count(*),
        'averageRating', COALESCE(round(avg(r.rating)::numeric, 2), 0)
      )
      FROM public.reviews r
      JOIN public.daycare_centers dc ON dc.id = r.center_id
      WHERE r.is_published = true
        AND r.moderation_status = 'approved'
        AND (v_city IS NULL OR lower(dc.city) = v_city)
    ),
    'operations', jsonb_build_object(
      'pendingDisputes', (SELECT count(*) FROM public.disputes WHERE status IN ('opened', 'under_review', 'waiting_for_response')),
      'resolvedDisputes', (SELECT count(*) FROM public.disputes WHERE status IN ('resolved', 'closed')),
      'expiringCertifications30d', (
        SELECT count(*) FROM public.provider_documents
        WHERE certification_status = 'verified'
          AND expires_at IS NOT NULL
          AND expires_at BETWEEN CURRENT_DATE AND (CURRENT_DATE + interval '30 days')::date
      ),
      'pendingCaregiverVerifications', (
        SELECT count(*) FROM public.caregivers WHERE is_background_checked = false AND is_active = true
      )
    ),
    'demoPayments', (
      SELECT jsonb_build_object(
        'isDemoOnly', true,
        'totalTransactions', count(*),
        'successfulCount', count(*) FILTER (WHERE p.payment_status = 'successful'),
        'failedCount', count(*) FILTER (WHERE p.payment_status = 'failed'),
        'cancelledCount', count(*) FILTER (WHERE p.payment_status = 'cancelled')
      )
      FROM public.payments p
      WHERE p.created_at >= v_start_ts AND p.created_at < v_end_ts
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_kpi_analytics(date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_kpi_analytics(date, date, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
