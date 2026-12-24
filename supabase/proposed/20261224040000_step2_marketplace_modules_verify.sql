-- ============================================================================
-- Little Steps — Step 2 Modules 1-7 Read-Only Database Verifier
-- Safe pre- and post-migration (SELECT-only via pg_catalog / information_schema)
-- ============================================================================

-- 1. Verify RLS enabled and zero PUBLIC/anon grants on new sensitive tables
SELECT
  t.table_name,
  c.relrowsecurity AS rls_enabled,
  EXISTS (
    SELECT 1 FROM information_schema.role_table_grants g
    WHERE g.table_schema = 'public'
      AND g.table_name = t.table_name
      AND g.grantee IN ('PUBLIC', 'anon')
  ) AS has_public_or_anon_grants
FROM (VALUES
  ('parent_approval_logs'),
  ('disputes'),
  ('dispute_messages'),
  ('dispute_audit_logs'),
  ('service_categories'),
  ('age_groups'),
  ('daycare_center_categories'),
  ('daycare_center_age_groups'),
  ('document_verification_logs')
) AS t(table_name)
LEFT JOIN pg_class c
  ON c.relname = t.table_name
 AND c.relnamespace = 'public'::regnamespace
ORDER BY t.table_name;

-- 2. Verify all new SECURITY DEFINER RPCs & triggers retain empty search_path & safe EXECUTE grants
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS signature,
  p.prosecdef AS security_definer,
  (p.proconfig @> ARRAY['search_path=""']::text[] OR p.proconfig @> ARRAY['search_path=']::text[]) AS empty_search_path,
  has_function_privilege('PUBLIC', p.oid, 'EXECUTE') AS public_can_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'search_public_daycare_locations',
    'is_approved_parent',
    'admin_review_parent_account',
    'create_booking_dispute',
    'post_dispute_message',
    'admin_transition_dispute',
    'admin_upsert_service_category',
    'admin_upsert_age_group',
    'admin_review_certification',
    'get_admin_kpi_analytics'
  )
ORDER BY p.proname;

-- 3. Verify safe public views omit sensitive columns
SELECT
  table_name AS view_name,
  string_agg(column_name, ', ' ORDER BY ordinal_position) AS exposed_columns
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'public_daycare_services',
    'public_slot_service_windows',
    'public_service_categories',
    'public_age_groups',
    'public_center_categories',
    'public_center_age_groups',
    'public_center_certifications'
  )
GROUP BY table_name
ORDER BY table_name;

-- 4. Verify dispute_messages RLS hides internal admin notes from non-admins
SELECT
  tablename,
  policyname,
  cmd,
  roles,
  qual
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('disputes', 'dispute_messages', 'dispute_audit_logs', 'parent_approval_logs', 'document_verification_logs')
ORDER BY tablename, policyname;
