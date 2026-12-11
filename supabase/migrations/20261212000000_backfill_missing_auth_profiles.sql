-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- Incremental Auth Profile Backfill & PostgREST Schema Cache Reload
--
-- Purpose:
-- - Safely repairs any pre-existing `auth.users` rows that were created on a
--   Supabase project BEFORE `20261210000000_initial_schema.sql` installed
--   `trg_on_auth_user_created` (`public.handle_new_user()`).
-- - Idempotent (`ON CONFLICT (id) DO NOTHING`), strictly preserves role
--   security (maps only `'parent'` or `'provider'`, NEVER `'admin'`), and does
--   not duplicate `trg_on_auth_user_created` or weaken RLS.
-- ============================================================================

BEGIN;

INSERT INTO public.profiles (id, role, full_name)
SELECT
  u.id,
  CASE
    WHEN COALESCE(u.raw_user_meta_data ->> 'intended_role', '') = 'provider'
      THEN 'provider'::public.user_role
    ELSE 'parent'::public.user_role
  END AS role,
  left(
    COALESCE(
      NULLIF(btrim(COALESCE(u.raw_user_meta_data ->> 'full_name', '')), ''),
      NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
      'Little Steps User'
    ),
    120
  ) AS full_name
FROM auth.users AS u
LEFT JOIN public.profiles AS p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
