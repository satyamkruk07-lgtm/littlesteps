-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED INCREMENTAL MIGRATION (DO NOT APPLY WITHOUT EXPLICIT APPROVAL)
-- Dependency Order: Apply AFTER 20261224020000_public_catalog_privacy_and_views_consolidated.sql
--
-- Purpose:
--   1. Auditable User & Parental Consent Records (`public.user_consents` + RPCs).
--   2. Safe Child/Account Anonymization & Privacy Request Tracking (`public.privacy_requests`,
--      `safe_remove_or_anonymize_child`, `request_account_erasure`, `record_privacy_export_request`)
--      preserving financial/booking audit history without destructive cascades.
--   3. Document Binary Security Metadata (`provider_documents.malware_scan_status`,
--      `metadata_stripped`) & Append-Only Signed URL Access Auditing (`public.document_access_logs`).
--   4. Append-Only Structured Security Event Ledger (`public.security_event_logs`).
--   5. Extend `consume_authenticated_rate_limit()` allowlist with `data_export`,
--      `account_deletion`, and `consent_update`.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. USER CONSENT LEDGER (NO CHILD PII STORED HERE)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  consent_type text NOT NULL CHECK (
    consent_type IN (
      'terms_of_service',
      'privacy_policy',
      'parental_guardian_authority',
      'essential_cookies'
    )
  ),
  policy_version text NOT NULL CHECK (char_length(btrim(policy_version)) BETWEEN 2 AND 64),
  status text NOT NULL DEFAULT 'granted' CHECK (status IN ('granted', 'withdrawn')),
  purpose text NOT NULL CHECK (char_length(btrim(purpose)) BETWEEN 5 AND 300),
  source text NOT NULL CHECK (char_length(btrim(source)) BETWEEN 2 AND 80),
  granted_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_consents_user_type UNIQUE (user_id, consent_type),
  CONSTRAINT chk_user_consents_status_timestamps CHECK (
    (status = 'granted' AND withdrawn_at IS NULL)
    OR
    (status = 'withdrawn' AND withdrawn_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_user_consents_user_status
  ON public.user_consents (user_id, consent_type, status);

ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_consents FROM PUBLIC, anon;
GRANT SELECT ON public.user_consents TO authenticated;

DROP POLICY IF EXISTS user_consents_select_policy ON public.user_consents;
CREATE POLICY user_consents_select_policy
  ON public.user_consents FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS user_consents_deny_direct_insert ON public.user_consents;
CREATE POLICY user_consents_deny_direct_insert
  ON public.user_consents FOR INSERT
  TO authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS user_consents_deny_direct_update ON public.user_consents;
CREATE POLICY user_consents_deny_direct_update
  ON public.user_consents FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS user_consents_deny_direct_delete ON public.user_consents;
CREATE POLICY user_consents_deny_direct_delete
  ON public.user_consents FOR DELETE
  TO authenticated
  USING (false);

CREATE OR REPLACE FUNCTION public.record_user_consent(
  p_consent_type text,
  p_policy_version text,
  p_purpose text,
  p_source text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_type text := lower(btrim(COALESCE(p_consent_type, '')));
  v_ver text := NULLIF(btrim(COALESCE(p_policy_version, '')), '');
  v_purpose text := NULLIF(btrim(COALESCE(p_purpose, '')), '');
  v_source text := NULLIF(btrim(COALESCE(p_source, '')), '');
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_type NOT IN (
    'terms_of_service',
    'privacy_policy',
    'parental_guardian_authority',
    'essential_cookies'
  ) THEN
    RAISE EXCEPTION 'Unsupported consent type';
  END IF;

  IF v_ver IS NULL OR v_purpose IS NULL OR v_source IS NULL THEN
    RAISE EXCEPTION 'Consent metadata fields cannot be empty';
  END IF;

  INSERT INTO public.user_consents (
    user_id, consent_type, policy_version, status, purpose, source, granted_at, withdrawn_at
  )
  VALUES (
    v_uid, v_type, left(v_ver, 64), 'granted', left(v_purpose, 300), left(v_source, 80), now(), NULL
  )
  ON CONFLICT (user_id, consent_type)
  DO UPDATE SET
    policy_version = EXCLUDED.policy_version,
    status = 'granted',
    purpose = EXCLUDED.purpose,
    source = EXCLUDED.source,
    granted_at = now(),
    withdrawn_at = NULL,
    updated_at = now()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_consent(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_user_consent(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.withdraw_user_consent(
  p_consent_type text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_type text := lower(btrim(COALESCE(p_consent_type, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.user_consents
  SET
    status = 'withdrawn',
    withdrawn_at = now(),
    updated_at = now()
  WHERE user_id = v_uid
    AND consent_type = v_type;

  IF NOT FOUND THEN
    INSERT INTO public.user_consents (
      user_id, consent_type, policy_version, status, purpose, source, granted_at, withdrawn_at
    )
    VALUES (
      v_uid, v_type, 'withdrawn-before-record', 'withdrawn', 'User withdrew consent via account settings.', 'settings_withdraw', now(), now()
    );
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_user_consent(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_user_consent(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.has_active_parental_consent()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT uc.status INTO v_status
  FROM public.user_consents uc
  WHERE uc.user_id = v_uid
    AND uc.consent_type = 'parental_guardian_authority';

  -- Legacy pre-consent accounts without an explicit withdrawal are treated as eligible
  -- until backfill / explicit re-consent policy, whereas explicit withdrawal blocks child creation.
  IF v_status = 'withdrawn' THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.has_active_parental_consent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_active_parental_consent() TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. PRIVACY REQUESTS & NON-DESTRUCTIVE ANONYMIZATION SAFEGUARDS
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_anonymized boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS anonymized_at timestamptz;

ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS is_anonymized boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS anonymized_at timestamptz;

CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_type text NOT NULL CHECK (request_type IN ('export', 'deletion')),
  status text NOT NULL CHECK (status IN ('pending_review', 'completed', 'rejected')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 300),
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_privacy_requests_user_type
  ON public.privacy_requests (user_id, request_type, requested_at DESC);

ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.privacy_requests FROM PUBLIC, anon;
GRANT SELECT ON public.privacy_requests TO authenticated;

DROP POLICY IF EXISTS privacy_requests_select_policy ON public.privacy_requests;
CREATE POLICY privacy_requests_select_policy
  ON public.privacy_requests FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS privacy_requests_deny_direct_write ON public.privacy_requests;
CREATE POLICY privacy_requests_deny_direct_write
  ON public.privacy_requests FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin())
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.record_privacy_export_request()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.privacy_requests (user_id, request_type, status, notes, processed_at)
  VALUES (v_uid, 'export', 'completed', 'Self-service JSON export generated.', now())
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_privacy_export_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_privacy_export_request() TO authenticated;

CREATE OR REPLACE FUNCTION public.safe_remove_or_anonymize_child(p_child_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_child public.children%ROWTYPE;
  v_open_count integer;
  v_history_count integer;
BEGIN
  IF v_uid IS NULL OR public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: parent ownership required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_child
  FROM public.children c
  WHERE c.id = p_child_id
    AND c.parent_id = v_uid
  FOR UPDATE;

  IF v_child.id IS NULL THEN
    RAISE EXCEPTION 'Child profile not found or access denied';
  END IF;

  SELECT
    (
      SELECT count(*)::integer FROM public.bookings b
      WHERE b.child_id = p_child_id AND b.status IN ('requested', 'accepted')
    ) +
    (
      SELECT count(*)::integer FROM public.subscriptions s
      WHERE s.child_id = p_child_id AND s.status IN ('pending', 'active', 'paused')
    )
  INTO v_open_count;

  IF v_open_count > 0 THEN
    RAISE EXCEPTION 'Cancel any active or pending bookings and subscriptions for this child before removing the profile';
  END IF;

  SELECT
    (
      SELECT count(*)::integer FROM public.bookings b WHERE b.child_id = p_child_id
    ) +
    (
      SELECT count(*)::integer FROM public.subscriptions s WHERE s.child_id = p_child_id
    )
  INTO v_history_count;

  IF v_history_count = 0 THEN
    DELETE FROM public.children WHERE id = p_child_id AND parent_id = v_uid;
    RETURN 'deleted';
  END IF;

  -- Preserve historical bookings/subscriptions/payments integrity while scrubbing child PII.
  UPDATE public.children
  SET
    first_name = 'Removed Child',
    is_anonymized = true,
    anonymized_at = now(),
    updated_at = now()
  WHERE id = p_child_id
    AND parent_id = v_uid;

  RETURN 'anonymized';
END;
$$;

REVOKE ALL ON FUNCTION public.safe_remove_or_anonymize_child(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safe_remove_or_anonymize_child(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_account_erasure(p_reason text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_reason text := NULLIF(left(btrim(COALESCE(p_reason, '')), 300), '');
  v_open_ops integer;
  v_has_history integer;
  v_status text;
BEGIN
  IF v_uid IS NULL OR public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: self-service erasure is restricted to authenticated parent/provider accounts'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    (SELECT count(*)::integer FROM public.bookings b WHERE b.parent_id = v_uid AND b.status IN ('requested', 'accepted')) +
    (SELECT count(*)::integer FROM public.subscriptions s WHERE s.parent_id = v_uid AND s.status IN ('pending', 'active', 'paused')) +
    (
      SELECT count(*)::integer
      FROM public.bookings b
      JOIN public.daycare_centers dc ON dc.id = b.center_id
      JOIN public.provider_profiles pp ON pp.id = dc.provider_id
      WHERE pp.user_id = v_uid AND b.status IN ('requested', 'accepted')
    )
  INTO v_open_ops;

  IF v_open_ops > 0 THEN
    v_status := 'pending_review';
  ELSE
    SELECT
      (SELECT count(*)::integer FROM public.bookings WHERE parent_id = v_uid) +
      (SELECT count(*)::integer FROM public.payments WHERE user_id = v_uid) +
      (SELECT count(*)::integer FROM public.provider_profiles WHERE user_id = v_uid)
    INTO v_has_history;

    -- Immediately anonymize direct profile and child PII while retaining non-PII financial/audit records.
    UPDATE public.profiles
    SET
      full_name = 'Deleted User',
      phone = NULL,
      city = NULL,
      avatar_url = NULL,
      is_anonymized = true,
      anonymized_at = now(),
      updated_at = now()
    WHERE id = v_uid;

    UPDATE public.children
    SET
      first_name = 'Removed Child',
      is_anonymized = true,
      anonymized_at = now(),
      updated_at = now()
    WHERE parent_id = v_uid;

    v_status := CASE WHEN v_has_history > 0 THEN 'completed' ELSE 'completed' END;
  END IF;

  INSERT INTO public.privacy_requests (user_id, request_type, status, notes, processed_at)
  VALUES (
    v_uid,
    'deletion',
    v_status,
    v_clean_reason,
    CASE WHEN v_status = 'completed' THEN now() ELSE NULL END
  );

  RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.request_account_erasure(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_account_erasure(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. DOCUMENT SCAN METADATA & APPEND-ONLY SIGNED URL ACCESS AUDIT LOG
-- ----------------------------------------------------------------------------

ALTER TABLE public.provider_documents
  ADD COLUMN IF NOT EXISTS malware_scan_status text NOT NULL DEFAULT 'scan_blocked_unconfigured'
    CHECK (malware_scan_status IN ('clean', 'infected', 'quarantined', 'scan_blocked_unconfigured', 'error')),
  ADD COLUMN IF NOT EXISTS metadata_stripped boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.document_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('provider', 'admin')),
  document_id uuid NOT NULL,
  bucket_id text NOT NULL CHECK (bucket_id = 'provider-documents'),
  target_provider_id uuid,
  expiry_seconds integer NOT NULL CHECK (expiry_seconds > 0 AND expiry_seconds <= 600),
  outcome text NOT NULL CHECK (outcome IN ('allow', 'deny', 'error')),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 120),
  correlation_id text NOT NULL CHECK (char_length(btrim(correlation_id)) BETWEEN 8 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_access_logs_doc_time
  ON public.document_access_logs (document_id, created_at DESC);

ALTER TABLE public.document_access_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.document_access_logs FROM PUBLIC, anon;
GRANT SELECT ON public.document_access_logs TO authenticated;

DROP POLICY IF EXISTS document_access_logs_select_policy ON public.document_access_logs;
CREATE POLICY document_access_logs_select_policy
  ON public.document_access_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS document_access_logs_deny_direct_write ON public.document_access_logs;
CREATE POLICY document_access_logs_deny_direct_write
  ON public.document_access_logs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.record_document_access_log(
  p_document_id uuid,
  p_bucket_id text,
  p_target_provider_id uuid,
  p_expiry_seconds integer,
  p_outcome text,
  p_correlation_id text,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_role text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF public.is_admin() THEN
    v_role := 'admin';
  ELSIF public.has_provider_profile() THEN
    v_role := 'provider';
  ELSE
    RAISE EXCEPTION 'Unauthorized: only providers or admins can log document access'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.document_access_logs (
    actor_id,
    actor_role,
    document_id,
    bucket_id,
    target_provider_id,
    expiry_seconds,
    outcome,
    reason,
    correlation_id
  )
  VALUES (
    v_uid,
    v_role,
    p_document_id,
    p_bucket_id,
    p_target_provider_id,
    p_expiry_seconds,
    lower(btrim(p_outcome)),
    NULLIF(left(btrim(COALESCE(p_reason, '')), 120), ''),
    left(btrim(p_correlation_id), 80)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_document_access_log(uuid, text, uuid, integer, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_document_access_log(uuid, text, uuid, integer, text, text, text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. APPEND-ONLY SECURITY EVENT LOGS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.security_event_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (char_length(btrim(category)) BETWEEN 3 AND 64),
  outcome text NOT NULL CHECK (outcome IN ('allow', 'deny', 'error', 'info')),
  correlation_id text NOT NULL CHECK (char_length(btrim(correlation_id)) BETWEEN 8 AND 80),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_event_logs_category_time
  ON public.security_event_logs (category, created_at DESC);

ALTER TABLE public.security_event_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.security_event_logs FROM PUBLIC, anon;
GRANT SELECT ON public.security_event_logs TO authenticated;

DROP POLICY IF EXISTS security_event_logs_select_policy ON public.security_event_logs;
CREATE POLICY security_event_logs_select_policy
  ON public.security_event_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS security_event_logs_deny_direct_write ON public.security_event_logs;
CREATE POLICY security_event_logs_deny_direct_write
  ON public.security_event_logs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.record_security_event(
  p_category text,
  p_outcome text,
  p_correlation_id text,
  p_metadata jsonb DEFAULT '{}'::jsonb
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
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.security_event_logs (
    actor_id, category, outcome, correlation_id, metadata
  )
  VALUES (
    v_uid,
    left(btrim(p_category), 64),
    lower(btrim(p_outcome)),
    left(btrim(p_correlation_id), 80),
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_security_event(text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_security_event(text, text, text, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. EXTEND AUTHENTICATED RATE-LIMIT ALLOWLIST FOR PRIVACY ACTIONS
-- ----------------------------------------------------------------------------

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
    'verification_resend',
    'data_export',
    'account_deletion',
    'consent_update'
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

-- ----------------------------------------------------------------------------
-- 6. APPEND-ONLY LOG IMMUTABILITY TRIGGERS & ANONYMIZED CHILD BOOKING GUARD
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_append_only_security_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Security and document access audit logs are strictly append-only';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_append_only_security_audit_logs()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_document_access_logs_immutable ON public.document_access_logs;
CREATE TRIGGER trg_document_access_logs_immutable
  BEFORE UPDATE OR DELETE ON public.document_access_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_append_only_security_audit_logs();

DROP TRIGGER IF EXISTS trg_security_event_logs_immutable ON public.security_event_logs;
CREATE TRIGGER trg_security_event_logs_immutable
  BEFORE UPDATE OR DELETE ON public.security_event_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_append_only_security_audit_logs();

CREATE OR REPLACE FUNCTION public.guard_non_anonymized_child_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.children c
    WHERE c.id = NEW.child_id
      AND c.is_anonymized = true
  ) THEN
    RAISE EXCEPTION 'Cannot create bookings or subscriptions for an anonymized child profile';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_non_anonymized_child_use()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bookings_non_anonymized_child ON public.bookings;
CREATE TRIGGER trg_bookings_non_anonymized_child
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_non_anonymized_child_use();

DROP TRIGGER IF EXISTS trg_subscriptions_non_anonymized_child ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_non_anonymized_child
  BEFORE INSERT ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_non_anonymized_child_use();

NOTIFY pgrst, 'reload schema';

COMMIT;
