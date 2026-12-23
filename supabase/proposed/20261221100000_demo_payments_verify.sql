-- ============================================================================
-- Little Steps - Phase 10 Demo Payment System
-- READ-ONLY PRE-DEPLOYMENT & POST-DEPLOYMENT VERIFICATION SQL
--
-- Safe SELECT-only checks that execute cleanly BOTH before and after
-- applying 20261221100000_demo_payments.sql (uses to_regclass(), never ::regclass).
-- ============================================================================

-- 1. Check whether public.payments exists (NULL before migration, 'payments' after)
SELECT to_regclass('public.payments') AS payments_table;

-- 2. Inspect constraints on public.payments (0 rows before migration)
SELECT
  conname AS constraint_name,
  contype AS constraint_type,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = to_regclass('public.payments')
ORDER BY conname;

-- 3. Inspect indexes (including partial unique indexes & idempotency index)
SELECT
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'payments'
ORDER BY indexname;

-- 4. Inspect RLS policies on public.payments (verify Parent + Admin only on direct SELECT)
SELECT
  policyname,
  cmd,
  roles,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'payments'
ORDER BY policyname;

-- 5. Verify table-level privileges (should have NO blanket INSERT/UPDATE/DELETE)
SELECT
  grantee,
  privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'payments'
ORDER BY grantee, privilege_type;

-- 6. Verify column-level SELECT privileges (idempotency_key must be excluded for authenticated)
SELECT
  c.column_name,
  EXISTS (
    SELECT 1
    FROM information_schema.column_privileges cp
    WHERE cp.table_schema = 'public'
      AND cp.table_name = 'payments'
      AND cp.column_name = c.column_name
      AND cp.grantee = 'authenticated'
      AND cp.privilege_type = 'SELECT'
  ) AS authenticated_can_select
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.table_name = 'payments'
ORDER BY c.ordinal_position;

-- 7. Verify process_demo_payment(), get_provider_payment_summaries(), and
--    guard_payment_changes() security & privileges (0 rows before migration)
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'process_demo_payment',
    'get_provider_payment_summaries',
    'guard_payment_changes'
  )
ORDER BY p.proname;
