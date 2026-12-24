-- ============================================================================
-- Little Steps — Phase 11 Privacy, Consent, Erasure & Audit Log Verifier
-- READ ONLY (Safe pre- and post-migration using to_regclass / pg_catalog)
-- ============================================================================

-- 1. Verify RLS enablement & zero anon/PUBLIC privileges on new privacy & audit tables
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
  ('user_consents'),
  ('privacy_requests'),
  ('document_access_logs'),
  ('security_event_logs')
) AS t(table_name)
LEFT JOIN pg_class c
  ON c.relname = t.table_name
 AND c.relnamespace = 'public'::regnamespace
ORDER BY t.table_name;

-- 2. Verify new SECURITY DEFINER RPCs carry search_path="" and zero PUBLIC/anon EXECUTE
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
    'record_user_consent',
    'withdraw_user_consent',
    'has_active_parental_consent',
    'record_privacy_export_request',
    'safe_remove_or_anonymize_child',
    'request_account_erasure',
    'record_document_access_log',
    'record_security_event',
    'consume_authenticated_rate_limit'
  )
ORDER BY p.proname;

-- 3. Verify anonymization and malware scan columns
SELECT
  table_name,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name IN ('profiles', 'children') AND column_name IN ('is_anonymized', 'anonymized_at'))
    OR
    (table_name = 'provider_documents' AND column_name IN ('malware_scan_status', 'metadata_stripped'))
  )
ORDER BY table_name, column_name;

-- 4. Verify RLS policy list for new tables
SELECT
  tablename,
  policyname,
  cmd,
  roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'user_consents',
    'privacy_requests',
    'document_access_logs',
    'security_event_logs'
  )
ORDER BY tablename, policyname;
