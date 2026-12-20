# Little Steps — Database Testing & Security Verification Plan

This document defines the full validation, RLS isolation, privacy, unified capacity, concurrency, and RPC privilege-escalation test suite for [20261210000000_initial_schema.sql](../supabase/migrations/20261210000000_initial_schema.sql) and [20261211000000_security_audit_fixes.sql](../supabase/migrations/20261211000000_security_audit_fixes.sql).

> **Important**: Never execute test SQL or migrations against the hosted production database. Run these scenarios only against an isolated local Supabase (`supabase start`) or disposable staging PostgreSQL instance inside rolled-back transactions (`BEGIN; ... ROLLBACK;`).

---

## 1. Test Harness & Role Simulation

Simulate Supabase Auth sessions inside `psql` or `pgTAP` without modifying production auth state:

```sql
-- Simulate authenticated user
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', '<USER_UUID>', 'role', 'authenticated')::text,
  true
);

-- Simulate unauthenticated visitor
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);
```

Seed isolated local fixtures (as `postgres`):
- `parent_a_uid`, `parent_b_uid`
- `provider_a_unverified_uid`, `provider_a_verified_uid`, `provider_b_verified_uid`
- `admin_uid` (explicitly inserted into `public.admin_users`)

---

## 2. Schema, Constraint & Phase 1 Payment Scope Tests

| Test ID | Scenario | Expected Result |
| --- | --- | --- |
| `VAL-01` | Inspect `pg_class.relrowsecurity` across all 13 `public` tables | `true` on every table; policies present for `SELECT`, `INSERT`, `UPDATE`, `DELETE` |
| `VAL-02` | Insert into `children` with invalid `age_group = 'teen'` | Fails `CHECK` constraint |
| `VAL-03` | Inspect `information_schema.columns` for `public.children` | Contains only `id`, `parent_id`, `first_name`, `age_group`, `created_at`, `updated_at` (zero medical/allergy/DOB/SSN/photo columns) |
| `VAL-04` | Insert `subscriptions` with `status = 'pending'` and `payment_status = 'offline_settled'` or `approved_by IS NOT NULL` | Fails `chk_subscriptions_pending_not_paid` and RLS `subscriptions_insert_policy` |
| `VAL-05` | Parent creates `create_monthly_subscription(...)` and immediately tries `create_booking(..., 'monthly', ...)` while subscription is `'pending'` | Fails (`Subscription must be active to create monthly bookings`) |
| `VAL-06` | Parent (or a provider who is also `parent_id` on that subscription) attempts `transition_subscription_status(sub_id, 'active', ...)` or tries marking `payment_status = 'offline_settled'` | Fails (`Unauthorized: only the center provider or an administrator can activate a subscription` / `only center provider or administrator can update offline payment status`) |
| `VAL-07` | Provider approves pending subscription via `transition_subscription_status(sub_id, 'active', 'Approved for Dec', 'unpaid_phase1')` | Succeeds; `status = 'active'`, `approved_by = provider_uid`, `approved_at` set, `payment_status = 'unpaid_phase1'` (never claims online payment) |
| `VAL-08` | Parent sets `bookings.post_completion_contact_authorized = true` while `status = 'requested'` or `'accepted'` | Fails `chk_bookings_post_completion_auth` |
| `VAL-09` | Insert `subscriptions` directly (or call `create_monthly_subscription(..., p_period_end := p_period_start + interval '36 days')`) with a period exceeding 35 days | Fails `chk_subscriptions_period_max_35_days` / raises `Subscription period cannot exceed 35 days` |
| `VAL-10` | Non-admin inserts `subscriptions` with `current_period_start = now() - interval '1 day'` or `now() + interval '120 days'` | Fails in `guard_subscription_changes()` (`Subscription start date must be between 5 minutes ago and 90 days in the future`) |
| `VAL-11` | Parent calls `create_monthly_subscription(child_id, center_id, plan_id, '2026-06-01T00:00:00Z'::timestamptz, NULL)` (or with valid `<= 35 days` hint) | Succeeds; server derives `current_period_end = current_period_start + interval '1 month'` regardless of client hint |
| `VAL-12` | Center provider attempts `UPDATE public.subscriptions SET payment_status = 'offline_settled'` while `status = 'pending'` | Fails (`Pending subscriptions cannot be marked settled prior to approval` and `chk_subscriptions_pending_not_paid`) |
| `VAL-13` | Center provider attempts `UPDATE public.bookings SET payment_status = 'offline_settled'` while `status` is `'requested'` or `'rejected'`, or changes `payment_status` to `'offline_settled'` during `'accepted' -> 'cancelled'` | Fails (`Bookings in status ... cannot be marked offline_settled` / `Offline settlement can only be recorded on accepted or completed bookings`) |
| `PLAN-01` | Provider attempts to update `center_id`, `billing_unit`, or `age_group` on a `pricing_plans` row already referenced by a `bookings` or `subscriptions` row | Blocked by `guard_pricing_plan_changes()` (`Cannot change center_id, billing_unit, or age_group on a pricing plan referenced by bookings or subscriptions`) |
| `PLAN-02` | Provider updates `billing_unit`, `age_group`, `price_cents`, or `is_active` on an unreferenced draft `pricing_plans` row | Succeeds |

---

## 3. Parent-to-Parent Data Isolation Tests

| Test ID | Action as `parent_a_uid` | Expected Result |
| --- | --- | --- |
| `PAR-ISO-01` | `SELECT * FROM public.profiles` | Returns **only** `parent_a_uid`'s row; `parent_b_uid` hidden |
| `PAR-ISO-02` | `INSERT INTO public.profiles` or `DELETE FROM public.profiles` | Denied by `REVOKE` and RLS (`profiles_deny_insert_policy`, `profiles_deny_delete_policy`) |
| `PAR-ISO-03` | `SELECT * FROM public.children` / `UPDATE public.children WHERE id = <parent_b_child>` / `DELETE` | Returns only `parent_a`'s children; 0 rows updated/deleted for `parent_b` |
| `PAR-ISO-04` | `INSERT INTO public.children (parent_id, first_name, age_group) VALUES (<parent_b_uid>, 'X', 'toddler')` | Blocked by `children_insert_policy` |
| `PAR-ISO-05` | `SELECT * FROM public.bookings` & `SELECT * FROM public.subscriptions` | Returns only `parent_a` records; 0 rows from `parent_b` |
| `PAR-ISO-06` | `SELECT * FROM public.notifications` & `UPDATE public.notifications SET is_read = true WHERE id = <parent_b_notif>` | Returns only `parent_a` notifications; 0 rows updated for `parent_b` |
| `PAR-ISO-07` | `CALL public.create_booking(<parent_b_child>, ...)` | Raises `Child record not found or not owned by parent` |
| `PAR-ISO-08` | `UPDATE public.reviews SET comment = 'tampered' WHERE id = <parent_b_review>` | 0 rows affected (blocked by `reviews_update_policy`) |

---

## 4. Provider-to-Provider Data Isolation & Verification Tests

| Test ID | Action | Expected Result |
| --- | --- | --- |
| `PRV-ISO-01` | `provider_a_verified_uid` queries `public.provider_profiles` | Returns only Provider A's profile; Provider B hidden |
| `PRV-ISO-02` | `provider_a_verified_uid` queries/updates/deletes Provider B's draft `daycare_centers`, `caregivers`, `pricing_plans`, or `availability_slots` | Returns 0 draft rows / 0 rows affected on `UPDATE`/`DELETE` |
| `PRV-ISO-03` | `provider_a_verified_uid` inserts `caregivers` or `availability_slots` pointing to Provider B's `center_id` | Blocked by `WITH CHECK (public.owns_center(center_id))` |
| `PRV-ISO-04` | `provider_a_verified_uid` selects `public.bookings`, `public.subscriptions`, or calls `transition_booking_status()` on Provider B's booking | Returns 0 rows / `Booking not found or access denied` |
| `PRV-ISO-05` | `provider_a_unverified_uid` inserts `daycare_centers` with `is_published = true` or updates draft to `is_published = true` | Blocked by RLS and `guard_daycare_center_publish()` |
| `PRV-ISO-06` | `provider_a_verified_uid` sets `caregivers.is_background_checked = true` | Forced `false` on `INSERT`; raises `Unauthorized` on `UPDATE` |
| `PRV-ISO-07` | Admin changes Provider A `verification_status` from `'approved'` to `'suspended'` | Trigger sets `is_published = false` on all Provider A centers |
| `PRV-ISO-08` | Verified (`approved`) non-admin Provider A updates `organization_name` or `license_number` on `public.provider_profiles` | Allowed, but `guard_provider_profile_changes()` resets `verification_status = 'pending'`, clears `verified_at`/`verified_by`/`rejection_reason`, unpublishes all Provider A centers, and `notify_provider_verification_change()` emits re-verification notification |
| `PRV-ISO-09` | Provider A with `verification_status = 'under_review'` updates `organization_name` or `license_number` | Resets `verification_status = 'pending'` and unpublishes any centers; harmless edits to `bio` alone while `'approved'` preserve verified status |
| `SLOT-01` | Provider updates `slot_type`, `starts_at`, or `ends_at` on an `availability_slots` row where `booked_count > 0` | Blocked by `guard_availability_slot_changes()` (`Cannot modify slot_type, starts_at, or ends_at when active or historical bookings exist on the slot`) |
| `SLOT-02` | Provider updates `is_active = false` on an `availability_slots` row where `booked_count > 0` (leaving `slot_type`, `starts_at`, `ends_at` untouched) | Succeeds; blocks future bookings via `handle_booking_insert_and_capacity()` while preserving existing reservations |

---

## 5. Unauthorized Child Profile Access & Parent Contact Privacy Tests

### 5.1 Child Profile Access (`public.children`)
```sql
-- Setup: parent_a creates child_1; books child_1 at Provider A's center (status = 'requested')
-- Test as provider_b_verified_uid (no booking for child_1):
SELECT count(*) FROM public.children WHERE id = '<child_1_id>';
-- Expected: 0

-- Test as provider_a_verified_uid while status IN ('requested', 'accepted'):
SELECT id, first_name, age_group FROM public.children WHERE id = '<child_1_id>';
-- Expected: 1 row (only minimal fields exist on table)

-- Provider A rejects or completes booking -> status becomes 'rejected' or 'completed':
SELECT count(*) FROM public.children WHERE id = '<child_1_id>';
-- Expected: 0 (provider access automatically revoked after terminal state)
```

### 5.2 Parent Contact Privacy (`public.profiles` & `get_booking_parent_contact`)
| Test ID | Scenario | Expected Result |
| --- | --- | --- |
| `PRIV-01` | `provider_a_verified_uid` runs `SELECT * FROM public.profiles WHERE id = <parent_a_uid>` (even with active/accepted booking!) | Returns **0 rows** (`profiles` is strictly owner + admin) |
| `PRIV-02` | `provider_a_verified_uid` calls `SELECT * FROM public.get_booking_parent_contact(<requested_booking_id>)` | Raises `Parent contact information is restricted to accepted bookings or explicitly authorized completed workflows` |
| `PRIV-03` | `provider_a_verified_uid` accepts booking (`transition_booking_status(..., 'accepted')`), then calls `get_booking_parent_contact(<accepted_booking_id>)` | Returns `(booking_id, parent_full_name, parent_phone)` only—no `city`, `avatar_url`, or `role` |
| `PRIV-04` | `provider_a_verified_uid` marks booking `'completed'`, then calls `get_booking_parent_contact(<completed_booking_id>)` | **Denied** (`post_completion_contact_authorized = false`) |
| `PRIV-05` | `parent_a_uid` calls `authorize_completed_booking_contact(<completed_booking_id>, true)`, then `provider_a_verified_uid` calls `get_booking_parent_contact(<completed_booking_id>)` | Succeeds and returns `(booking_id, parent_full_name, parent_phone)` |
| `PRIV-06` | `provider_b_verified_uid` or `parent_b_uid` calls `get_booking_parent_contact(<accepted_booking_id>)` | Raises `Unauthorized: only the booking center provider or an administrator can access parent contact details` |

---

## 6. Document Storage & Metadata Permission Tests

| Test ID | Action | Expected Result |
| --- | --- | --- |
| `DOC-01` | `anon` queries `public.provider_documents` or `storage.objects WHERE bucket_id = 'provider-documents'` | Permission denied on table; 0 rows on `storage.objects` |
| `DOC-02` | `parent_a_uid` queries `public.provider_documents` or attempts download/upload in `storage.objects` (`provider-documents`) | 0 rows / denied by `has_provider_profile()` |
| `DOC-03` | `provider_a_verified_uid` inserts `provider_documents` with `storage_path = '<provider_b_uid>/license.pdf'` | Blocked by `provider_documents_insert_policy` and `guard_provider_document_changes()` |
| `DOC-04` | `provider_a_verified_uid` uploads to `storage.objects` in `provider-documents` at path `<provider_b_uid>/license.pdf` | Blocked by `storage_provider_docs_insert` (`storage.foldername(name)[1] = auth.uid()::text`) |
| `DOC-05` | `provider_b_verified_uid` queries `storage.objects` or `provider_documents` for `<provider_a_uid>/license.pdf` | Returns 0 rows |
| `DOC-06` | `provider_a_verified_uid` updates own `provider_documents` to `verification_status = 'approved'` | Raises `Unauthorized: only administrators can review verification documents` |
| `DOC-07` | `admin_uid` selects and updates `provider_documents` to `'approved'` and downloads from `storage.objects` | Succeeds; sets `reviewed_by`, `reviewed_at`, and inserts `document_reviewed` notification |
| `DOC-08` | `provider_a_verified_uid` updates `document_type`, `center_id`, `caregiver_id`, `original_filename`, `mime_type`, `file_size_bytes`, or `expires_at` on a `provider_documents` row with `verification_status = 'approved'` (or `'under_review'`) | Blocked by `guard_provider_document_changes()` (`Unauthorized: document metadata cannot be modified while verification status is ...`) |
| `DOC-09` | `provider_a_verified_uid` attempts `UPDATE storage.objects` (`upsert: true` overwrite) or `DELETE FROM storage.objects` for a file referenced by an `'approved'` or `'under_review'` `provider_documents` row | Blocked by `storage_provider_docs_insert` / `storage_provider_docs_update` / `storage_provider_docs_delete` (`can_modify_provider_storage_object(name)` returns `false`) |
| `DOC-10` | `provider_a_verified_uid` replaces Storage object for a `'rejected'` document first, then updates `original_filename`/`file_size_bytes`/`expires_at` on `provider_documents` | Both Storage overwrite and metadata update succeed; trigger automatically resets `verification_status` from `'rejected'` to `'pending'` and clears `reviewed_by`, `reviewed_at`, and `reviewer_notes` |
| `DOC-11` | `provider_a_verified_uid` edits metadata or replaces Storage file on a `'pending'` `provider_documents` row | Succeeds; document remains `'pending'` |

---

## 7. Unified Physical Capacity & Concurrent Booking Tests

### 7.1 Combined Monthly + Drop-In Physical Capacity
| Test ID | Scenario | Expected Result |
| --- | --- | --- |
| `CAP-UNI-01` | Center has `total_capacity = 3`. Activate 2 monthly subscriptions (`status = 'active'`) for Dec 1–Dec 31. Create hourly slot on Dec 15 `09:00–10:00` with `capacity = 3`. | Both subscriptions active (`peak_occupancy = 2`). |
| `CAP-UNI-02` | Parent C books 1 hourly drop-in spot on Dec 15 `09:00–10:00` | Succeeds (`2 active subs + 1 drop-in = 3 <= 3`; `slot.booked_count = 1`). |
| `CAP-UNI-03` | Parent D tries to book a 2nd hourly drop-in spot on Dec 15 `09:00–10:00` (or on an overlapping daily slot Dec 15 `00:00–24:00`) | Fails with `Center physical capacity (3) reached when combining active subscriptions and drop-in bookings` even though `slot.booked_count (1) < slot.capacity (3)`! |
| `CAP-UNI-04` | One of the 2 active monthly subscribers books Dec 15 `09:00–10:00` (`booking_type = 'monthly'`, `subscription_id`) | Succeeds (`peak_occupancy` stays `3 <= 3`, `slot.booked_count` increments to `2 <= 3`)—monthly subscriber does not double-count against `total_capacity`. |
| `CAP-UNI-05` | With 2 active monthly subs + 1 hourly booking on Dec 15 `09:00–10:00`, provider tries activating a 3rd `'pending'` monthly subscription covering Dec 1–Dec 31 | Fails with `Cannot activate subscription: unified physical capacity (3) would be exceeded by existing bookings/subscriptions`! |
| `CAP-UNI-06` | Provider cancels or rejects the Dec 15 hourly booking, then retries activating the 3rd monthly subscription | Succeeds (`2 + 0 + 1 = 3 <= 3`). |
| `CAP-UNI-07` | Provider attempts to lower `daycare_centers.total_capacity` from `3` to `2` while 3 seats are reserved | Fails `guard_daycare_center_publish()` (`Cannot lower total_capacity below current peak reserved occupancy`). |

### 7.2 Two-Session Concurrent Capacity Race Simulation
Verify under two parallel `psql` connections when `total_capacity = 3`, `2` monthly subscriptions are `active`, and `1` hourly slot spot remains:

```sql
-- Session 1 (Parent C)
BEGIN;
SELECT public.create_booking('<child_c>', '<center_id>', '<hourly_plan>', 'hourly', '<slot_id>');
-- Hold transaction open (holds FOR UPDATE lock on daycare_centers row)

-- Session 2 (Parent D, executed concurrently before Session 1 commits)
BEGIN;
SELECT public.create_booking('<child_d>', '<center_id>', '<hourly_plan>', 'hourly', '<slot_id>');
-- Observe: Session 2 blocks waiting on Session 1's lock on daycare_centers.

-- Session 1
COMMIT;

-- Expected in Session 2 immediately upon Session 1 commit:
-- ERROR: Center physical capacity (3) reached when combining active subscriptions and drop-in bookings
-- Verify final state: total open bookings + active subs during window = 3 (zero overbooking).
```

### 7.3 Concurrent Subscription Activation vs Drop-In & Monthly Booking Concurrency
1. **Session 1 (Subscription Activation/Update)** starts `BEGIN;` and calls `SELECT public.transition_subscription_status('<pending_sub_id>', 'active');` when 1 physical spot remains (`UPDATE public.subscriptions` locks `subscriptions` first, then `guard_subscription_changes()` acquires `FOR UPDATE` on `daycare_centers`).
2. **Session 2 (Concurrent Drop-In Booking)** starts `BEGIN;` and calls `SELECT public.create_booking(...)` for an hourly booking overlapping the subscription period (`FOR UPDATE OF dc` on `daycare_centers`), verifying Session 2 blocks on `daycare_centers`, wakes when Session 1 commits, observes `peak_occupancy = total_capacity`, and fails cleanly.
3. **Deadlock-Free Concurrency Test (`CONC-SUB-01` — Monthly Booking vs Subscription Update)**:
   - Run simultaneous stress transactions calling `create_booking(..., booking_type := 'monthly', subscription_id := '<active_sub_id>')` in Session A while Session B calls `transition_subscription_status('<active_sub_id>', 'paused')` / `'active'` repeatedly on the same `(subscription_id, center_id)`.
   - Verify both `handle_booking_insert_and_capacity()` and `UPDATE public.subscriptions -> guard_subscription_changes()` acquire locks in strict `subscriptions -> daycare_centers` order, producing **zero** PostgreSQL deadlock errors (`40P01`) and preserving consistent capacity/status invariants.

### 7.4 Child Overlap, Completion Roles & Monthly Hours Allowance
| Test ID | Scenario | Expected Result |
| --- | --- | --- |
| `OVL-01` | Child 1 has `'requested'` booking `10:00–12:00`; Parent attempts `11:00–13:00` at another center | Fails (`Child already has an active or requested booking during this time window`). |
| `OVL-02` | Child 1 books back-to-back `12:00–14:00` | Succeeds (`[)` interval does not overlap). |
| `BKG-COMP-01` | Parent (or a provider who is also `parent_id` on an `'accepted'` booking) calls `transition_booking_status(booking_id, 'completed')` or updates `status = 'completed'` directly | Fails (`Unauthorized: only the center provider (non-parent) or admin can mark a booking completed`). |
| `BKG-COMP-02` | Legitimate center provider (`v_is_provider AND NOT v_is_parent`) marks an `'accepted'` booking `'completed'`, or parent cancels a `'requested'`/`'accepted'` booking `'cancelled'` | Both succeed and update `status_changed_at` / `status_changed_by` server-side. |
| `SUB-HRS-01` | Monthly plan has `included_hours_per_month = 20`. Book 20 hours, then attempt 2 more hours | First 20 hours succeed; extra 2 hours fail with `Monthly subscription included hours (20) exceeded`. |
| `SUB-CNL-01` | Provider pauses or cancels an `'active'` subscription that has future `'requested'`/`'accepted'` monthly bookings | `notify_subscription_events()` cancels future monthly bookings and releases slot `booked_count`. |

---

## 8. RPC, Audit Timestamp & Privilege Escalation Tests

| Test ID | Attack Vector | Expected Result |
| --- | --- | --- |
| `PRIV-ESC-01` | `anon` calls `create_booking`, `transition_booking_status`, `get_booking_parent_contact`, `create_monthly_subscription`, `transition_subscription_status`, `can_modify_provider_storage_object`, or `is_admin` | Permission denied (`REVOKE ALL ... FROM PUBLIC, anon`) |
| `PRIV-ESC-02` | `authenticated` user calls internal functions directly: `SELECT public.get_center_peak_occupancy(...)`, `SELECT public.handle_booking_insert_and_capacity()`, `SELECT public.guard_profile_update()`, `SELECT public.guard_child_changes()`, or `SELECT public.guard_pricing_plan_changes()` | Permission denied (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`) |
| `PRIV-ESC-03` | Signup with `raw_user_meta_data = '{"intended_role":"admin","role":"admin"}'` | `profiles.role` created as `'parent'`; `admin_users` untouched |
| `PRIV-ESC-04` | Authenticated user sets `user_metadata.role = 'admin'` via `supabase.auth.updateUser()` | `public.is_admin()` returns `false`; zero RLS policies read `user_metadata` |
| `PRIV-ESC-05` | Authenticated user runs `INSERT INTO public.admin_users (user_id) VALUES (auth.uid())` | Blocked by `REVOKE` and `admin_users_deny_insert_policy` |
| `PRIV-ESC-06` | Authenticated user runs `UPDATE public.profiles SET role = 'provider' WHERE id = auth.uid()` | Blocked by `guard_profile_update()` |
| `PRIV-ESC-07` | Authenticated user runs `DELETE FROM public.bookings` or `DELETE FROM public.subscriptions` | Blocked by `REVOKE` and `*_deny_delete_policy` |
| `PRIV-ESC-08` | Authenticated user runs `UPDATE public.availability_slots SET booked_count = 0` directly | Blocked by `guard_availability_slot_changes()` |
| `PRIV-ESC-09` | Parent calls `transition_booking_status(<own_booking>, 'accepted')` or `transition_booking_status(<own_booking>, 'completed')` on own center | Blocked (`v_is_provider AND NOT v_is_parent` required) |
| `PRIV-ESC-10` | Authenticated user runs `INSERT INTO public.notifications` for another user | Blocked by `notifications_insert_policy` (`WITH CHECK (public.is_admin())`) |
| `PRIV-ESC-11` | Parent calls `authorize_completed_booking_contact(<other_parent_booking>, true)` | Fails (`Completed booking not found or access denied`) |
| `PRIV-ESC-12` | Non-admin inserts with backdated `created_at` across user-writable tables (`children`, `provider_profiles`, `daycare_centers`, `caregivers`, `provider_documents`, `pricing_plans`, `availability_slots`, `subscriptions`, `bookings`, `reviews`) or attempts `UPDATE ... SET created_at = ...` | Inserts normalize `created_at := now()`; updates reject any `created_at` modification |
| `PRIV-ESC-13` | Parent or provider updates `bookings.status_changed_at` or `bookings.status_changed_by` without changing `bookings.status` (e.g., while editing notes) | Blocked (`Unauthorized: status audit fields cannot be modified without a status change`) |
| `PRIV-ESC-14` | Non-admin updates `subscriptions.cancelled_at` or `cancellation_reason` without transitioning `status` to `'cancelled'` | Blocked (`Unauthorized: cancelled_at cannot be modified without a cancellation transition` / `cancellation_reason can only be set upon cancellation`), and actual cancellations overwrite `cancelled_at := now()` |

---

## 9. Admin-Only Role Isolation & Regression Tests (`20261212112000_admin_parent_role_isolation.sql`)

Execute using genuine authenticated JWT sessions (`SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = ...;` or separate Supabase Auth client sessions for `admin_uid`, `parent_a_uid`, `provider_a_verified_uid`) — never as `postgres` or `service_role`.

### 9.1 Admin Direct-API / RPC Isolation Tests (`admin_uid` with `profiles.role = 'parent'` and `admin_users.is_active = true`)
| Test ID | Direct RLS / RPC Operation | Expected Result |
| --- | --- | --- |
| `ADM-ISO-01` | `admin_uid` runs `INSERT INTO public.children (parent_id, first_name, age_group) VALUES (<admin_uid>, 'Test', 'toddler')` | Denied by `children_insert_policy` (`NOT public.is_admin()`) |
| `ADM-ISO-02` | `admin_uid` runs `UPDATE` or `DELETE` on `public.children` where `parent_id = <admin_uid>` | Denied / 0 rows affected by `children_update_policy` / `children_delete_policy` (`NOT public.is_admin()`) |
| `ADM-ISO-03` | `admin_uid` runs direct `INSERT INTO public.bookings (parent_id, ...)` | Denied by `bookings_insert_policy` (`NOT public.is_admin()`) |
| `ADM-ISO-04` | `admin_uid` calls `SELECT public.create_booking(...)` | Rejected with SQLSTATE `42501` (`Unauthorized: administrator accounts cannot create parent bookings`) |
| `ADM-ISO-05` | `admin_uid` runs direct `INSERT INTO public.subscriptions (parent_id, ...)` | Denied by `subscriptions_insert_policy` (`NOT public.is_admin()`) |
| `ADM-ISO-06` | `admin_uid` calls `SELECT public.create_monthly_subscription(...)` | Rejected with SQLSTATE `42501` (`Unauthorized: administrator accounts cannot create parent subscriptions`) |
| `ADM-ISO-07` | `admin_uid` runs `INSERT INTO public.reviews (booking_id, parent_id, center_id, rating)` | Denied by `reviews_insert_policy` (`NOT public.is_admin()`) |
| `ADM-ISO-08` | `admin_uid` attempts provider onboarding: `INSERT INTO public.provider_profiles`, `provider_documents`, `daycare_centers`, or upload to `storage.objects` (`provider-documents`) | Denied by `*_insert_policy` / `storage_provider_docs_insert` (`NOT public.is_admin()`) |
| `ADM-ISO-09` | `admin_uid` verifies `provider_profiles` (`'approved'`), reviews `provider_documents`, moderates `reviews`, transitions bookings/subscriptions, and inserts `notifications` | **Succeeds** — all Admin oversight/moderation policies remain intact |

### 9.2 Parent Regression Tests (`parent_a_uid` with `admin_users` absent/inactive)
| Test ID | Operation | Expected Result |
| --- | --- | --- |
| `PAR-REG-01` | `parent_a_uid` inserts, updates, and deletes own `children` record | **Succeeds** (`public.is_admin()` returns `false`) |
| `PAR-REG-02` | `parent_a_uid` creates booking via `public.create_booking(...)` and cancels via `transition_booking_status(..., 'cancelled')` | **Succeeds** |
| `PAR-REG-03` | `parent_a_uid` creates subscription via `public.create_monthly_subscription(...)` | **Succeeds** (`status = 'pending'`, 1-month server-derived period) |
| `PAR-REG-04` | `parent_a_uid` inserts review for own completed booking | **Succeeds** |

### 9.3 Provider Regression Tests (`provider_a_verified_uid` with `admin_users` absent)
| Test ID | Operation | Expected Result |
| --- | --- | --- |
| `PRO-REG-01` | `provider_a_verified_uid` inserts/updates `provider_profiles`, `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, and `provider_documents` + `storage.objects` | **Succeeds** (`public.is_admin()` returns `false`) |
| `PRO-REG-02` | `provider_a_verified_uid` attempts Admin-only operations (`provider_profiles.verification_status = 'approved'`, `provider_documents.verification_status = 'approved'`, `INSERT INTO public.notifications`, `INSERT INTO public.admin_users`) | **Denied** by existing triggers and RLS policies |
