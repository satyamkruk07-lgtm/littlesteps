-- ============================================================================
-- PHASE 11 FIND-01 (OPTION A) — FINAL READ-ONLY SECURITY VERIFIER (v2)
-- Safe to execute both BEFORE and AFTER Option A migration.
-- Strictly read-only SELECT catalog queries (no mutations).
--
-- Checks Covered:
-- 1. Base table & provider_profiles ownership, RLS enablement (relrowsecurity /
--    relforcerowsecurity).
-- 2. Complete SELECT + non-SELECT policy inventory on the 5 catalog tables AND
--    provider_profiles, plus anomaly flags for TO PUBLIC / unsafe anon rules.
-- 3. Cross-schema inventory of ALL policies referencing the 7 helper functions.
-- 4. Effective role attributes & role-membership inheritance for anon,
--    authenticated, authenticator, and view owners.
-- 5. Base table + provider_profiles privileges (PUBLIC, anon SELECT/INSERT/
--    UPDATE/DELETE/TRUNCATE, authenticated preservation).
-- 6. Column-level privileges for PUBLIC and anon on base tables + provider_profiles.
-- 7. Public views owner, superuser/BYPASSRLS, underlying table SELECT grants,
--    security options (security_barrier, security_invoker), and grants.
-- 8. Exact public column allowlist verification (reports missing & extra cols).
-- 9. Helper functions SECURITY DEFINER, search_path, owner, PUBLIC/anon/auth grants.
-- ============================================================================

-- 1. Base Table & provider_profiles Ownership and RLS Flags
SELECT
  c.relname AS table_name,
  pg_get_userbyid(c.relowner) AS table_owner,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'provider_profiles',
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews'
  )
ORDER BY c.relname;

-- 2. Complete Policy Inventory (SELECT + Non-SELECT) on 5 Catalog Tables & provider_profiles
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
      COALESCE(p.qual, '') ~* '(owns_provider_profile|owns_center|is_admin|has_provider_profile|provider_has_active_child_booking|is_provider_verified|is_center_publicly_visible|auth\.uid)'
      OR COALESCE(p.with_check, '') ~* '(owns_provider_profile|owns_center|is_admin|has_provider_profile|provider_has_active_child_booking|is_provider_verified|is_center_publicly_visible|auth\.uid)'
    )
  ) AS flag_unsafe_anon_or_public_policy,
  p.qual,
  p.with_check
FROM pg_policies p
WHERE p.schemaname = 'public'
  AND p.tablename IN (
    'provider_profiles',
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews'
  )
ORDER BY p.tablename, p.cmd, p.policyname;

-- 3. All Public/Storage Policies Referencing Any of the 7 Helper Functions
SELECT
  p.schemaname,
  p.tablename,
  p.policyname,
  p.cmd,
  p.roles,
  ('anon' = ANY(p.roles) OR 'public' = ANY(p.roles)) AS exposed_to_anon_or_public,
  p.qual,
  p.with_check
FROM pg_policies p
WHERE p.schemaname IN ('public', 'storage')
  AND (
    COALESCE(p.qual, '') ~* '(is_admin|owns_provider_profile|owns_center|has_provider_profile|provider_has_active_child_booking|is_provider_verified|is_center_publicly_visible)'
    OR COALESCE(p.with_check, '') ~* '(is_admin|owns_provider_profile|owns_center|has_provider_profile|provider_has_active_child_booking|is_provider_verified|is_center_publicly_visible)'
  )
ORDER BY p.schemaname, p.tablename, p.policyname;

-- 4. Effective Role Attributes & Role Inheritance (anon, authenticated, authenticator)
SELECT
  r.rolname AS role_name,
  r.rolsuper AS is_superuser,
  r.rolbypassrls AS has_bypassrls,
  r.rolcanlogin AS can_login,
  COALESCE(
    ARRAY(
      SELECT g.rolname
      FROM pg_auth_members am
      JOIN pg_roles g ON g.oid = am.roleid
      WHERE am.member = r.oid
      ORDER BY g.rolname
    ),
    '{}'::text[]
  ) AS member_of_roles
FROM pg_roles r
WHERE r.rolname IN ('anon', 'authenticated', 'authenticator', 'service_role', 'postgres')
ORDER BY r.rolname;

-- 5. Base Table & provider_profiles Privileges (PUBLIC, anon DML/TRUNCATE, authenticated)
WITH target_tables(table_name) AS (
  VALUES
    ('provider_profiles'),
    ('daycare_centers'),
    ('caregivers'),
    ('pricing_plans'),
    ('availability_slots'),
    ('reviews')
)
SELECT
  t.table_name,
  (to_regclass('public.' || t.table_name) IS NOT NULL) AS exists,
  has_table_privilege('public', to_regclass('public.' || t.table_name), 'SELECT') AS public_select,
  has_table_privilege('anon', to_regclass('public.' || t.table_name), 'SELECT') AS anon_select,
  has_table_privilege('anon', to_regclass('public.' || t.table_name), 'INSERT') AS anon_insert,
  has_table_privilege('anon', to_regclass('public.' || t.table_name), 'UPDATE') AS anon_update,
  has_table_privilege('anon', to_regclass('public.' || t.table_name), 'DELETE') AS anon_delete,
  has_table_privilege('anon', to_regclass('public.' || t.table_name), 'TRUNCATE') AS anon_truncate,
  has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'SELECT') AS auth_select,
  (
    has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'INSERT')
    AND has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'UPDATE')
    AND has_table_privilege('authenticated', to_regclass('public.' || t.table_name), 'DELETE')
  ) AS auth_dml_preserved
FROM target_tables t
WHERE to_regclass('public.' || t.table_name) IS NOT NULL
ORDER BY t.table_name;

-- 6. Column-Level Privileges Granted to PUBLIC or anon on Base Tables & provider_profiles
-- Expected AFTER Option A: 0 rows returned.
SELECT
  cp.table_name,
  cp.column_name,
  cp.grantee,
  cp.privilege_type
FROM information_schema.column_privileges cp
WHERE cp.table_schema = 'public'
  AND cp.table_name IN (
    'provider_profiles',
    'daycare_centers',
    'caregivers',
    'pricing_plans',
    'availability_slots',
    'reviews'
  )
  AND cp.grantee IN ('PUBLIC', 'anon')
ORDER BY cp.table_name, cp.column_name, cp.grantee, cp.privilege_type;

-- 7. Public View Owner, Superuser/BYPASSRLS, Underlying Table Grants, Security Options & Permissions
WITH target_views(view_name, base_table) AS (
  VALUES
    ('public_daycare_centers', 'daycare_centers'),
    ('public_caregivers', 'caregivers'),
    ('public_pricing_plans', 'pricing_plans'),
    ('public_availability_slots', 'availability_slots'),
    ('public_reviews', 'reviews')
)
SELECT
  tv.view_name,
  (c.oid IS NOT NULL AND c.relkind = 'v') AS view_exists,
  pg_get_userbyid(c.relowner) AS view_owner,
  r.rolsuper AS owner_is_superuser,
  r.rolbypassrls AS owner_bypassrls,
  CASE WHEN c.oid IS NOT NULL
    THEN has_table_privilege(c.relowner, to_regclass('public.' || tv.base_table), 'SELECT')
  END AS owner_select_on_base_table,
  CASE WHEN c.oid IS NOT NULL
    THEN has_table_privilege(c.relowner, to_regclass('public.provider_profiles'), 'SELECT')
  END AS owner_select_on_provider_profiles,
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
      OR has_table_privilege('anon', c.oid, 'TRUNCATE')
    )
  END AS anon_any_write_or_truncate,
  CASE WHEN c.oid IS NOT NULL
    THEN has_table_privilege('authenticated', c.oid, 'SELECT')
  END AS auth_select,
  v.definition AS view_definition
FROM target_views tv
LEFT JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = tv.view_name
LEFT JOIN pg_roles r ON r.oid = c.relowner
LEFT JOIN pg_views v ON v.schemaname = 'public' AND v.viewname = tv.view_name
ORDER BY tv.view_name;

-- 8. Exact Public Column Allowlist Check (Reports Missing AND Extra Columns)
WITH expected_view_columns(view_name, expected_cols) AS (
  VALUES
    (
      'public_daycare_centers',
      ARRAY['id','name','slug','description','city','state','country','is_24_7','min_age_months','max_age_months']::text[]
    ),
    (
      'public_caregivers',
      ARRAY['id','center_id','display_name','title','bio','years_experience','certifications','languages']::text[]
    ),
    (
      'public_pricing_plans',
      ARRAY['id','center_id','name','billing_unit','price_cents','currency','age_group','included_hours_per_month']::text[]
    ),
    (
      'public_availability_slots',
      ARRAY['id','center_id','slot_type','starts_at','ends_at','has_availability']::text[]
    ),
    (
      'public_reviews',
      ARRAY['id','center_id','rating','comment','created_at']::text[]
    )
),
actual_view_columns AS (
  SELECT
    col.table_name AS view_name,
    array_agg(col.column_name::text ORDER BY col.ordinal_position) AS actual_cols
  FROM information_schema.columns col
  WHERE col.table_schema = 'public'
    AND col.table_name IN (
      'public_daycare_centers',
      'public_caregivers',
      'public_pricing_plans',
      'public_availability_slots',
      'public_reviews'
    )
  GROUP BY col.table_name
)
SELECT
  e.view_name,
  COALESCE(a.actual_cols, '{}'::text[]) AS actual_columns,
  e.expected_cols AS expected_columns,
  ARRAY(
    SELECT u FROM unnest(e.expected_cols) AS u
    EXCEPT
    SELECT u FROM unnest(COALESCE(a.actual_cols, '{}'::text[])) AS u
    ORDER BY 1
  ) AS missing_columns,
  ARRAY(
    SELECT u FROM unnest(COALESCE(a.actual_cols, '{}'::text[])) AS u
    EXCEPT
    SELECT u FROM unnest(e.expected_cols) AS u
    ORDER BY 1
  ) AS extra_columns,
  (
    COALESCE(a.actual_cols, '{}'::text[]) = e.expected_cols
  ) AS exact_ordered_allowlist_match
FROM expected_view_columns e
LEFT JOIN actual_view_columns a ON a.view_name = e.view_name
ORDER BY e.view_name;

-- 9. Helper Functions Security & EXECUTE Matrix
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
