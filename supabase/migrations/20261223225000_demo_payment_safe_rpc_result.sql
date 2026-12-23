-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED Incremental Migration: Safe RPC Result for process_demo_payment(...)
-- (DO NOT APPLY TO REMOTE DATABASE WITHOUT EXPLICIT APPROVAL)
--
-- Security Correction:
-- - Replaces public.process_demo_payment(...) return type from composite
--   `public.payments` (which included `idempotency_key`, `failure_reason`, and
--   internal columns in SECURITY DEFINER RPC output) to an explicit 10-column
--   safe result set containing ONLY:
--     id, booking_id, subscription_id, amount_cents, currency, payment_status,
--     payment_mode, transaction_reference, paid_at, created_at
-- - Drops and recreates public.process_demo_payment(uuid, uuid, text, text)
--   WITHOUT `CASCADE` (PostgreSQL forbids changing return type via
--   CREATE OR REPLACE FUNCTION).
-- - Preserves ALL existing validation, Admin isolation, Parent role guard,
--   pg_advisory_xact_lock serialization, idempotency checks, FOR UPDATE locks,
--   server-derived amounts, indexes, and RLS policies.
-- ============================================================================

BEGIN;

REVOKE ALL ON FUNCTION public.process_demo_payment(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.process_demo_payment(
  uuid, uuid, text, text
);

CREATE FUNCTION public.process_demo_payment(
  p_booking_id uuid DEFAULT NULL,
  p_subscription_id uuid DEFAULT NULL,
  p_simulated_outcome text DEFAULT 'successful',
  p_idempotency_key text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  booking_id uuid,
  subscription_id uuid,
  amount_cents integer,
  currency char(3),
  payment_status text,
  payment_mode text,
  transaction_reference text,
  paid_at timestamptz,
  created_at timestamptz
)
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

    RETURN QUERY
    SELECT
      v_existing.id,
      v_existing.booking_id,
      v_existing.subscription_id,
      v_existing.amount_cents,
      v_existing.currency,
      v_existing.payment_status,
      v_existing.payment_mode,
      v_existing.transaction_reference,
      v_existing.paid_at,
      v_existing.created_at;
    RETURN;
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
        RETURN QUERY
        SELECT
          v_existing.id,
          v_existing.booking_id,
          v_existing.subscription_id,
          v_existing.amount_cents,
          v_existing.currency,
          v_existing.payment_status,
          v_existing.payment_mode,
          v_existing.transaction_reference,
          v_existing.paid_at,
          v_existing.created_at;
        RETURN;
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
        RETURN QUERY
        SELECT
          v_existing.id,
          v_existing.booking_id,
          v_existing.subscription_id,
          v_existing.amount_cents,
          v_existing.currency,
          v_existing.payment_status,
          v_existing.payment_mode,
          v_existing.transaction_reference,
          v_existing.paid_at,
          v_existing.created_at;
        RETURN;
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

  RETURN QUERY
  SELECT
    v_created.id,
    v_created.booking_id,
    v_created.subscription_id,
    v_created.amount_cents,
    v_created.currency,
    v_created.payment_status,
    v_created.payment_mode,
    v_created.transaction_reference,
    v_created.paid_at,
    v_created.created_at;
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
