-- ============================================================================
-- Little Steps - Phase 9 Booking Workflow Refinements
-- READ-ONLY PRE-DEPLOYMENT VERIFICATION SQL
--
-- Safe to run in Supabase SQL Editor: performs SELECT queries ONLY (no DDL/DML).
-- Run BEFORE applying 20261221000000_booking_workflow_refinements.sql to
-- inspect existing triggers, functions, grants, enums, and booking notes state.
-- ============================================================================

-- 1. Verify exact triggers attached to public.bookings (confirm only one notify trigger)
SELECT
  t.tgname AS trigger_name,
  CASE
    WHEN (t.tgtype & 2) <> 0 THEN 'BEFORE'
    WHEN (t.tgtype & 64) <> 0 THEN 'INSTEAD OF'
    ELSE 'AFTER'
  END AS timing,
  concat_ws(', ',
    CASE WHEN (t.tgtype & 4) <> 0 THEN 'INSERT' END,
    CASE WHEN (t.tgtype & 8) <> 0 THEN 'DELETE' END,
    CASE WHEN (t.tgtype & 16) <> 0 THEN 'UPDATE' END
  ) AS events,
  t.tgenabled AS enabled_flag,
  p.proname AS function_name
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE n.nspname = 'public'
  AND c.relname = 'bookings'
  AND NOT t.tgisinternal
ORDER BY t.tgname;

-- 2. Verify all triggers across the public schema referencing notify_booking_events()
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  t.tgname AS trigger_name,
  t.tgenabled AS enabled_flag
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = t.tgfoid
JOIN pg_namespace pn ON pn.oid = p.pronamespace
WHERE pn.nspname = 'public'
  AND p.proname = 'notify_booking_events'
  AND NOT t.tgisinternal;

-- 3. Inspect security mode, search_path, and argument signatures of target functions
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'transition_booking_status',
    'notify_booking_events',
    'handle_booking_insert_and_capacity',
    'handle_booking_update_and_capacity',
    'handle_booking_delete_capacity'
  )
ORDER BY p.proname;

-- 4. Verify EXECUTE privileges on target functions for PUBLIC, anon, authenticated
SELECT
  p.proname AS function_name,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'transition_booking_status',
    'notify_booking_events',
    'handle_booking_insert_and_capacity',
    'handle_booking_update_and_capacity',
    'handle_booking_delete_capacity'
  )
ORDER BY p.proname;

-- 5. Verify notification_type enum labels cover all booking lifecycle events
SELECT
  e.enumsortorder,
  e.enumlabel
FROM pg_enum e
JOIN pg_type t ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
  AND t.typname = 'notification_type'
ORDER BY e.enumsortorder;

-- 6. Check whether public.booking_moderation_notes already exists
SELECT
  to_regclass('public.booking_moderation_notes') AS moderation_notes_table;

-- 7. Check for any bookings with orphaned provider_profiles or missing center names
SELECT
  count(*) AS bookings_missing_provider_profile
FROM public.bookings b
JOIN public.daycare_centers dc ON dc.id = b.center_id
LEFT JOIN public.provider_profiles pp ON pp.id = dc.provider_id
WHERE pp.id IS NULL;

-- 8. Check if any existing bookings were transitioned by an active admin previously
--    (helps audit whether historical provider_notes contain any admin-entered notes)
SELECT
  b.id AS booking_id,
  b.status,
  b.status_changed_by,
  b.status_changed_at,
  b.provider_notes IS NOT NULL AS has_provider_notes
FROM public.bookings b
JOIN public.admin_users au ON au.user_id = b.status_changed_by
WHERE au.is_active = true
ORDER BY b.status_changed_at DESC
LIMIT 25;

-- 9. Check slot capacity invariant on existing availability_slots (should return 0 rows)
SELECT
  id,
  center_id,
  capacity,
  booked_count
FROM public.availability_slots
WHERE booked_count < 0 OR booked_count > capacity;
