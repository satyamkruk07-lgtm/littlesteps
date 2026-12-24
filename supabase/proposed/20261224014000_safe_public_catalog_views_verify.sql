-- ============================================================================
-- PHASE 11 FIND-01 (OPTION A) — READ-ONLY COMPREHENSIVE SECURITY VERIFIER
-- Safe to execute both BEFORE and AFTER 20261224014000_safe_public_catalog_views.sql.
-- Strictly read-only SELECT catalog queries (no mutations).
--
-- Covers all 19 verification requirements:
--  1. RLS enabled on all 5 base tables
--  2. Every SELECT policy on these tables
--  3. All non-SELECT policies
--  4. Policies granted to PUBLIC (and any unsafe anon policies)
--  5. Anonymous table-level privileges
--  6. Anonymous column-level privileges
--  7. PUBLIC inherited table & column privileges
--  8. Public view existence
--  9. Public view definitions
-- 10. Public view owners
-- 11. View security options (security_barrier, security_invoker)
-- 12. Anonymous SELECT access to intended public views
-- 13. Anonymous INSERT/UPDATE/DELETE denial on base tables & views
-- 14. Restricted function EXECUTE privileges (anon)
-- 15. Function SECURITY DEFINER settings
-- 16. Function search_path configuration
-- 17. Function owners
-- 18. Unintended PUBLIC EXECUTE privileges
-- 19. Authenticated privilege preservation (base tables, views, functions)
-- ============================================================================

-- 1. RLS Enabled Check on Base Catalog Tables (and provider_profiles)
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews',
    'provider_profiles'
  )
ORDER BY c.relname;

-- 2 & 3 & 4. Complete Policy Inventory (SELECT + non-SELECT) & Anomaly Detector
SELECT
  p.tablename,
  p.policyname,
  p.cmd,
  p.permissive,
  p.roles,
  ('public' = ANY(p.roles)) AS granted_to_public,
  ('anon' = ANY(p.roles)) AS granted_to_anon,
  (
    ('anon' = ANY(p.roles) OR 'public' = ANY(p.roles))
    AND (
      COALESCE(p.qual, '') ~* '(owns_provider_profile|owns_center|is_admin|has_provider_profile|provider_has_active_child_booking|auth\.uid)'
      OR COALESCE(p.with_check, '') ~* '(owns_provider_profile|owns_center|is_admin|has_provider_profile|provider_has_active_child_booking|auth\.uid)'
    )
  ) AS flag_unsafe_anon_or_public_policy,
  p.qual,
  p.with_check
FROM pg_policies p
WHERE p.schemaname = 'public'
  AND p.tablename IN (
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews'
  )
ORDER BY p.tablename, p.cmd, p.policyname;

-- 5, 7, 13 & 19 (Part A). Base Table Privileges (PUBLIC, anon, authenticated)
WITH target_tables(table_name) AS (
  VALUES
    ('daycare_centers'),
    ('caregivers'),
    ('pricing_plans'),
    ('availability_slots'),
    ('reviews')
)
SELECT
  t.table_name,
  (to_regclass('public.' || t.table_name) IS NOT NULL) AS exists,
  CASE WHEN to_regclass('public.' || t.table_name) IS NOT NULL
    THEN has_table_privilege('public', to_regclass('public.' || t.table_name), 'SELECT')
  END AS public_select,
  CASE WHEN to_regclass('public.' || t.table_name) IS NOT NULL
    THEN has_table_privilege('anon', to_regclass('public.' || t.table_name), 'SELECT')
  END AS anon_select,
  CASE WHEN to_regclass('public.' || t.table_name) IS NOT NULL
    THEN (
      has_table_privilege('anon', to_regclass('public.' || t.table_name), 'INSERT')
      OR has_table_privilege('anon', to_regclass('public.' || t.table_name), 'UPDATE')
      OR has_table_privilege('anon', to_regclass('public.' || t.table_name), 'DELETE')
    )
  END AS anon_any_dml,
  CASE WHEN to_regclass('public.' || t.table_name) IS NOT NULL
    THEN has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'SELECT')
  END AS auth_select,
  CASE WHEN to_regclass('public.' || t.table_name) IS NOT NULL
    THEN (
      has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'INSERT')
      AND has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'UPDATE')
      AND has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'DELETE')
    )
  END AS auth_dml_preserved
FROM target_tables t
ORDER BY t.table_name;

-- 6 & 7. Column-Level Privileges Granted to anon or PUBLIC on Base Catalog Tables
-- Expected AFTER Option A: 0 rows returned.
SELECT
  cp.table_name,
  cp.column_name,
  cp.grantee,
  cp.privilege_type
FROM information_schema.column_privileges cp
WHERE cp.table_schema = 'public'
  AND cp.table_name IN (
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews'
  )
  AND cp.grantee IN ('PUBLIC', 'anon')
ORDER BY cp.table_name, cp.column_name, cp.grantee, cp.privilege_type;

-- 8, 9, 10, 11, 12, 13 & 19 (Part B). Public Views Existence, Owner, Options, Grants & Definition
WITH target_views(view_name) AS (
  VALUES
    ('public_daycare_centers'),
    ('public_caregivers'),
    ('public_pricing_plans'),
    ('public_availability_slots'),
    ('public_reviews')
)
SELECT
  tv.view_name,
  (c.oid IS NOT NULL AND c.relkind = 'v') AS view_exists,
  pg_get_userbyid(c.relowner) AS view_owner,
  c.reloptions AS view_security_options,
  CASE WHEN c.oid IS NOT NULL
    THEN has_table_privilege('public', c.oid, 'SELECT')
  END AS public_select,
  CASE WHEN c.oid IS NOT NULL
    THEN has_table_privilege('anon', c.oid, 'SELECT')
  END AS anon_select,
  CASE WHEN c.oid IS NOT NULL
    THEN (
      has_table_privilege('anon', c.oid, 'INSERT')
      OR has_table_privilege('anon', c.oid, 'UPDATE')
      OR has_table_privilege('anon', c.oid, 'DELETE')
    )
  END AS anon_any_dml,
  CASE WHEN c.oid IS NOT NULL
    THEN has_table_privilege('authenticated', c.oid, 'SELECT')
  END AS auth_select,
  v.definition AS view_definition
FROM target_views tv
LEFT JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = tv.view_name
LEFT JOIN pg_views v ON v.schemaname = 'public' AND v.viewname = tv.view_name
ORDER BY tv.view_name;

-- Verify View Projected Columns Exclude Sensitive Fields (reviews.parent_id/booking_id, etc.)
SELECT
  c.table_name AS view_name,
  array_agg(c.column_name::text ORDER BY c.ordinal_position) AS exposed_columns,
  bool_or(
    (c.table_name = 'public_reviews' AND c.column_name IN ('parent_id', 'booking_id', 'is_published', 'updated_at'))
    OR (c.table_name = 'public_daycare_centers' AND c.column_name IN ('provider_id', 'contact_phone', 'contact_email', 'address_line1', 'address_line2', 'postal_code', 'latitude', 'longitude', 'total_capacity', 'is_published'))
    OR (c.table_name = 'public_availability_slots' AND c.column_name IN ('capacity', 'booked_count', 'is_active'))
    OR (c.table_name = 'public_caregivers' AND c.column_name IN ('is_background_checked', 'is_active'))
  ) AS flag_sensitive_column_exposed
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.table_name IN (
    'public_daycare_centers',
    'public_caregivers',
    'public_pricing_plans',
    'public_availability_slots',
    'public_reviews'
  )
GROUP BY c.table_name
ORDER BY c.table_name;

-- 14, 15, 16, 17, 18 & 19 (Part C). Helper Functions Security & EXECUTE Matrix
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_userbyid(p.proowner) AS function_owner,
  p.prosecdef AS is_security_definer,
  (p.proconfig @> ARRAY['search_path=""']::text[]) AS empty_search_path,
  p.proconfig AS raw_config,
  has_function_privilege('public', p.oid, 'EXECUTE') AS public_can_execute,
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
