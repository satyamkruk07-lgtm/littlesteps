-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED Incremental Migration: Phase 10 Demo Payment System
-- (DO NOT APPLY TO REMOTE DATABASE WITHOUT EXPLICIT APPROVAL)
--
-- Evaluation Mode Only — No Real Money Transactions:
-- - Introduces public.payments strictly locked to:
--     payment_provider = 'demo'
--     payment_mode     = 'demo'
--     payment_method   = 'Demo Payment'
-- - Requires a non-null per-attempt idempotency_key (8..100 chars) and serializes
--   concurrent attempts for the same (user_id, idempotency_key) using a
--   transaction-level advisory lock (pg_advisory_xact_lock) BEFORE rechecking
--   existing rows.
-- - Prevents reusing an idempotency_key across different bookings/subscriptions.
-- - Least-privilege column & table security:
--     * Direct INSERT/UPDATE/DELETE on public.payments is revoked/denied.
--     * authenticated receives column-level SELECT EXCLUDING idempotency_key.
--     * Direct RLS SELECT on public.payments is limited to the owning Parent
--       and active Admins (excluding Providers).
--     * Providers read scoped non-PII transaction summaries exclusively via
--       public.get_provider_payment_summaries(uuid[]).
-- - Preserves Phase 9 booking statuses ('requested' remains 'requested' after
--   successful demo payment), capacity triggers, and notification triggers.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. DEMO PAYMENTS TABLE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  payment_provider text NOT NULL DEFAULT 'demo' CHECK (payment_provider = 'demo'),
  payment_mode text NOT NULL DEFAULT 'demo' CHECK (payment_mode = 'demo'),
  payment_method text NOT NULL DEFAULT 'Demo Payment' CHECK (payment_method = 'Demo Payment'),
  payment_status text NOT NULL CHECK (payment_status IN ('pending', 'successful', 'failed', 'cancelled')),
  transaction_reference text NOT NULL UNIQUE CHECK (transaction_reference ~ '^DEMO-[A-Z0-9-]{8,48}$'),
  idempotency_key text NOT NULL CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 100),
  failure_reason text CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 300),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_payments_exactly_one_target CHECK (
    (booking_id IS NOT NULL AND subscription_id IS NULL)
    OR
    (booking_id IS NULL AND subscription_id IS NOT NULL)
  ),
  CONSTRAINT chk_payments_paid_at_consistency CHECK (
    (payment_status = 'successful' AND paid_at IS NOT NULL)
    OR
    (payment_status <> 'successful' AND paid_at IS NULL)
  )
);

-- Prevent duplicate successful demo payments for the same booking or subscription.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_success_per_booking
  ON public.payments (booking_id)
  WHERE booking_id IS NOT NULL AND payment_status = 'successful';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_success_per_subscription
  ON public.payments (subscription_id)
  WHERE subscription_id IS NOT NULL AND payment_status = 'successful';

-- Prevent duplicate retries/double-clicks using per-user idempotency keys.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_user_idempotency
  ON public.payments (user_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_payments_user_created
  ON public.payments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_center_created
  ON public.payments (center_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_status_created
  ON public.payments (payment_status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. INTEGRITY TRIGGERS ON public.payments
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_payment_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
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

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payments_guard ON public.payments;
CREATE TRIGGER trg_payments_guard
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_payment_changes();

-- ----------------------------------------------------------------------------
-- 3. LEAST-PRIVILEGE COLUMN GRANTS & ROW LEVEL SECURITY
--    - idempotency_key is excluded from authenticated column SELECT grants.
--    - Direct SELECT on public.payments is scoped strictly to owning Parent
--      and active Admins; Providers use get_provider_payment_summaries().
--    - PostgREST relationship columns (user_id, center_id, booking_id,
--      subscription_id) remain selectable for Parent & Admin joins.
-- ----------------------------------------------------------------------------

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.payments FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  user_id,
  center_id,
  booking_id,
  subscription_id,
  amount_cents,
  currency,
  payment_provider,
  payment_mode,
  payment_method,
  payment_status,
  transaction_reference,
  failure_reason,
  paid_at,
  created_at,
  updated_at
) ON public.payments TO authenticated;

DROP POLICY IF EXISTS payments_select_policy ON public.payments;
CREATE POLICY payments_select_policy
  ON public.payments FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_admin()
  );

DROP POLICY IF EXISTS payments_deny_insert_policy ON public.payments;
CREATE POLICY payments_deny_insert_policy
  ON public.payments FOR INSERT
  TO authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS payments_deny_update_policy ON public.payments;
CREATE POLICY payments_deny_update_policy
  ON public.payments FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS payments_deny_delete_policy ON public.payments;
CREATE POLICY payments_deny_delete_policy
  ON public.payments FOR DELETE
  TO authenticated
  USING (false);

-- ----------------------------------------------------------------------------
-- 4. PROVIDER-SCOPED NON-PII PAYMENT SUMMARY RPC
--    Excludes user_id, idempotency_key, failure_reason, payment_provider,
--    payment_method, and updated_at. Enforces owns_center(center_id).
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_provider_payment_summaries(
  p_center_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  center_id uuid,
  booking_id uuid,
  subscription_id uuid,
  payment_status text,
  payment_mode text,
  transaction_reference text,
  amount_cents integer,
  currency char(3),
  paid_at timestamptz,
  created_at timestamptz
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
    p.id,
    p.center_id,
    p.booking_id,
    p.subscription_id,
    p.payment_status,
    p.payment_mode,
    p.transaction_reference,
    p.amount_cents,
    p.currency,
    p.paid_at,
    p.created_at
  FROM public.payments p
  WHERE public.owns_center(p.center_id)
    AND (p_center_ids IS NULL OR p.center_id = ANY(p_center_ids))
  ORDER BY p.created_at DESC
  LIMIT 400;
END;
$$;

REVOKE ALL ON FUNCTION public.get_provider_payment_summaries(uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_provider_payment_summaries(uuid[])
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. SERVER-AUTHORITATIVE DEMO CHECKOUT RPC: process_demo_payment(...)
--    - Requires non-null p_idempotency_key (8..100 chars).
--    - Acquires pg_advisory_xact_lock on stable 64-bit hash of
--      ('demo_pay:' || auth.uid() || ':' || idempotency_key) BEFORE lookup.
--    - Rejects reusing the same key for a different booking/subscription.
--    - Returns existing row for genuine retry of the same attempt.
--    - Derives amount_cents, currency, and center_id strictly from DB rows.
--    - Leaves bookings.status ('requested'/'accepted') and capacity untouched.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.process_demo_payment(
  p_booking_id uuid DEFAULT NULL,
  p_subscription_id uuid DEFAULT NULL,
  p_simulated_outcome text DEFAULT 'successful',
  p_idempotency_key text DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_outcome text := lower(btrim(COALESCE(p_simulated_outcome, 'successful')));
  v_clean_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_lock_key bigint;
  v_existing public.payments%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_center_id uuid;
  v_amount_cents integer;
  v_currency char(3);
  v_tx_ref text;
  v_failure_reason text := NULL;
  v_created public.payments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator accounts cannot initiate parent demo payments'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.role = 'parent'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: only Parent accounts can initiate demo payments'
      USING ERRCODE = '42501';
  END IF;

  IF (p_booking_id IS NULL AND p_subscription_id IS NULL)
     OR (p_booking_id IS NOT NULL AND p_subscription_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Provide exactly one of p_booking_id or p_subscription_id';
  END IF;

  IF v_clean_outcome NOT IN ('successful', 'failed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid simulated outcome. Must be successful, failed, or cancelled';
  END IF;

  IF v_clean_idem IS NULL
     OR char_length(v_clean_idem) < 8
     OR char_length(v_clean_idem) > 100 THEN
    RAISE EXCEPTION 'A valid idempotency key (8-100 characters) is required';
  END IF;

  -- Serialize concurrent calls for the same (user_id, idempotency_key) before lookup.
  v_lock_key := ('x' || pg_catalog.substr(
    pg_catalog.md5('demo_pay:' || v_uid::text || ':' || v_clean_idem),
    1,
    16
  ))::bit(64)::bigint;
  PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

  -- Recheck inside the transaction advisory lock.
  SELECT * INTO v_existing
  FROM public.payments p
  WHERE p.user_id = v_uid
    AND p.idempotency_key = v_clean_idem;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.booking_id IS DISTINCT FROM p_booking_id
       OR v_existing.subscription_id IS DISTINCT FROM p_subscription_id THEN
      RAISE EXCEPTION 'Idempotency key has already been used for a different booking or subscription';
    END IF;
    RETURN v_existing;
  END IF;

  IF p_booking_id IS NOT NULL THEN
    SELECT * INTO v_booking
    FROM public.bookings b
    WHERE b.id = p_booking_id
    FOR UPDATE;

    IF v_booking.id IS NULL OR v_booking.parent_id <> v_uid THEN
      RAISE EXCEPTION 'Booking not found or access denied';
    END IF;

    IF v_booking.booking_type = 'monthly' OR v_booking.total_price_cents <= 0 THEN
      RAISE EXCEPTION 'This booking is covered by a monthly plan and has no separate payable balance';
    END IF;

    IF v_booking.status NOT IN ('requested', 'accepted') THEN
      RAISE EXCEPTION 'Demo payment is only available for requested or accepted bookings (current status: %)', v_booking.status;
    END IF;

    SELECT * INTO v_existing
    FROM public.payments p
    WHERE p.booking_id = v_booking.id
      AND p.payment_status = 'successful'
    LIMIT 1;

    IF v_existing.id IS NOT NULL THEN
      IF v_clean_outcome = 'successful' THEN
        RETURN v_existing;
      END IF;
      RAISE EXCEPTION 'A successful demo payment already exists for this booking';
    END IF;

    v_center_id := v_booking.center_id;
    v_amount_cents := v_booking.total_price_cents;
    v_currency := v_booking.currency;
  ELSE
    SELECT * INTO v_sub
    FROM public.subscriptions s
    WHERE s.id = p_subscription_id
    FOR UPDATE;

    IF v_sub.id IS NULL OR v_sub.parent_id <> v_uid THEN
      RAISE EXCEPTION 'Subscription not found or access denied';
    END IF;

    IF v_sub.monthly_price_cents <= 0 THEN
      RAISE EXCEPTION 'Subscription has no payable amount';
    END IF;

    IF v_sub.status NOT IN ('pending', 'active') THEN
      RAISE EXCEPTION 'Demo payment is only available for pending or active subscriptions (current status: %)', v_sub.status;
    END IF;

    SELECT * INTO v_existing
    FROM public.payments p
    WHERE p.subscription_id = v_sub.id
      AND p.payment_status = 'successful'
    LIMIT 1;

    IF v_existing.id IS NOT NULL THEN
      IF v_clean_outcome = 'successful' THEN
        RETURN v_existing;
      END IF;
      RAISE EXCEPTION 'A successful demo payment already exists for this subscription';
    END IF;

    v_center_id := v_sub.center_id;
    v_amount_cents := v_sub.monthly_price_cents;
    v_currency := v_sub.currency;
  END IF;

  IF v_clean_outcome = 'failed' THEN
    v_failure_reason := 'Simulated demo payment failure for evaluation testing.';
  ELSIF v_clean_outcome = 'cancelled' THEN
    v_failure_reason := 'Demo checkout cancelled by user.';
  END IF;

  v_tx_ref := 'DEMO-' || to_char(timezone('UTC', now()), 'YYYYMMDD') || '-' ||
              upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  INSERT INTO public.payments (
    user_id,
    center_id,
    booking_id,
    subscription_id,
    amount_cents,
    currency,
    payment_provider,
    payment_mode,
    payment_method,
    payment_status,
    transaction_reference,
    idempotency_key,
    failure_reason,
    paid_at
  )
  VALUES (
    v_uid,
    v_center_id,
    p_booking_id,
    p_subscription_id,
    v_amount_cents,
    v_currency,
    'demo',
    'demo',
    'Demo Payment',
    v_clean_outcome,
    v_tx_ref,
    v_clean_idem,
    v_failure_reason,
    CASE WHEN v_clean_outcome = 'successful' THEN now() ELSE NULL END
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.process_demo_payment(
  uuid, uuid, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_demo_payment(
  uuid, uuid, text, text
) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
