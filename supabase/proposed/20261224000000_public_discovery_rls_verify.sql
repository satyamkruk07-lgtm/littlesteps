-- ============================================================================
-- PHASE 11.2 — PUBLIC CATALOG DISCOVERY RLS VERIFICATION (READ-ONLY)
-- Safe to run both BEFORE and AFTER applying 20261224000000_public_discovery_rls_fix.sql.
-- ============================================================================

-- 1. Inspect SELECT policies on public catalog tables
SELECT
  tablename,
  policyname,
  roles,
  cmd,
  qual
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews'
  )
  AND cmd = 'SELECT'
ORDER BY tablename, policyname;

-- 2. Verify anonymous EXECUTE privilege isolation on helper functions
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'is_admin',
    'owns_provider_profile',
    'owns_center',
    'has_provider_profile',
    'provider_has_active_child_booking',
    'is_provider_verified',
    'is_center_publicly_visible'
  )
ORDER BY p.proname;
