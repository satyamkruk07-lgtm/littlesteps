# Little Steps — Database Architecture & Security Design

This document specifies the PostgreSQL database architecture, Row Level Security (RLS) model, unified physical capacity model, Phase 1 approval/billing boundaries, least-privilege grants, and child-privacy safeguards for **Little Steps – Trusted 24×7 Childcare Platform**.

The schema is defined in [20261210000000_initial_schema.sql](../supabase/migrations/20261210000000_initial_schema.sql) and integrates directly with Supabase Auth, Supabase PostgreSQL, Supabase Storage, and the Next.js 16 SSR foundation (`supabase.auth.getClaims()` + cookie-based sessions).

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 account profile"
    AUTH_USERS ||--o| ADMIN_USERS : "privileged admin allowlist"
    PROFILES ||--o{ CHILDREN : "parent owns"
    PROFILES ||--o| PROVIDER_PROFILES : "provider onboarding"
    PROFILES ||--o{ BOOKINGS : "parent creates"
    PROFILES ||--o{ SUBSCRIPTIONS : "parent requests"
    PROFILES ||--o{ REVIEWS : "parent authors"
    PROFILES ||--o{ NOTIFICATIONS : "recipient receives"

    PROVIDER_PROFILES ||--o{ DAYCARE_CENTERS : "operates"
    PROVIDER_PROFILES ||--o{ PROVIDER_DOCUMENTS : "submits verification"
    ADMIN_USERS ||--o{ PROVIDER_PROFILES : "verifies"
    ADMIN_USERS ||--o{ PROVIDER_DOCUMENTS : "reviews"

    DAYCARE_CENTERS ||--o{ CAREGIVERS : "employs"
    DAYCARE_CENTERS ||--o{ PROVIDER_DOCUMENTS : "center compliance"
    DAYCARE_CENTERS ||--o{ PRICING_PLANS : "offers"
    DAYCARE_CENTERS ||--o{ AVAILABILITY_SLOTS : "publishes drop-in windows"
    DAYCARE_CENTERS ||--o{ SUBSCRIPTIONS : "hosts monthly plans"
    DAYCARE_CENTERS ||--o{ BOOKINGS : "receives"
    DAYCARE_CENTERS ||--o{ REVIEWS : "rated by"

    CAREGIVERS ||--o{ PROVIDER_DOCUMENTS : "caregiver credentials"

    CHILDREN ||--o{ SUBSCRIPTIONS : "enrolled in"
    CHILDREN ||--o{ BOOKINGS : "booked for"

    PRICING_PLANS ||--o{ SUBSCRIPTIONS : "quotes monthly rate"
    PRICING_PLANS ||--o{ BOOKINGS : "prices booking"

    AVAILABILITY_SLOTS ||--o{ BOOKINGS : "tracks slot attendance"
    SUBSCRIPTIONS ||--o{ BOOKINGS : "covers monthly care"
    BOOKINGS ||--o| REVIEWS : "verified completed stay"
    BOOKINGS ||--o{ NOTIFICATIONS : "triggers alerts"
    DAYCARE_CENTERS ||--o{ NOTIFICATIONS : "context reference"
```

---

## 2. Custom PostgreSQL Enums

| Enum | Values | Purpose |
| --- | --- | --- |
| `public.user_role` | `parent`, `provider` | Non-privileged account type in `profiles`. Intentionally excludes `admin`. |
| `public.verification_status` | `pending`, `under_review`, `approved`, `rejected`, `suspended` | Provider organization and verification document review lifecycle. |
| `public.document_type` | `government_id`, `childcare_license`, `background_check`, `first_aid_certification`, `safety_inspection`, `insurance_certificate`, `other` | Classification of private verification documents. |
| `public.slot_type` | `hourly`, `daily` | Time-window granularity for `availability_slots`. |
| `public.pricing_billing_unit` | `hourly`, `daily`, `monthly` | Billing unit for `pricing_plans`. |
| `public.booking_type` | `hourly`, `daily`, `monthly` | Booking classification on `bookings`. |
| `public.booking_status` | `requested`, `accepted`, `rejected`, `cancelled`, `completed` | Booking lifecycle state machine. |
| `public.subscription_status` | `pending`, `active`, `paused`, `cancelled`, `expired` | Monthly subscription lifecycle. |
| `public.phase1_payment_status` | `unpaid_phase1`, `offline_settled` | Phase 1 settlement state (online card processing is out of scope). |
| `public.notification_type` | `booking_requested`, `booking_accepted`, `booking_rejected`, `booking_cancelled`, `booking_completed`, `subscription_created`, `subscription_updated`, `provider_verified`, `provider_rejected`, `document_reviewed`, `review_received`, `system` | System-generated notification categories. |

---

## 3. Table Descriptions & Key Constraints

### 3.1 `public.profiles`
Stores baseline account data linked 1:1 to `auth.users(id)` (`ON DELETE CASCADE`).
- **Columns**: `id` (PK/FK), `role` (`user_role`, default `'parent'`), `full_name`, `phone`, `avatar_url`, `city`, `created_at`, `updated_at`.
- **Privacy & Integrity**:
  - Created solely by `handle_new_user()` trigger on `auth.users` insert; direct client `INSERT` and `DELETE` are revoked and denied via RLS.
  - `SELECT` is restricted strictly to `(SELECT auth.uid()) = id OR public.is_admin()`. Providers **cannot** query `public.profiles` directly.
  - `guard_profile_update()` keeps `id` and `created_at` immutable and blocks non-admins from changing `role`.

### 3.2 `public.admin_users`
Isolated allowlist of active platform administrators (`user_id` PK/FK -> `auth.users(id)`).
- **Columns**: `user_id`, `is_active`, `granted_by`, `notes`, `created_at`, `updated_at`.
- **Security**: `anon` has zero privileges; `authenticated` has `SELECT` limited to `(SELECT auth.uid()) = user_id` (prevents admin roster enumeration). All client writes are denied via `REVOKE` + `WITH CHECK (false)` / `USING (false)`.

### 3.3 `public.children`
Privacy-minimized child records owned by a parent (`parent_id` -> `profiles(id)`).
- **Columns**: `id` (PK), `parent_id` (FK), `first_name` (1–60 chars), `age_group` (`infant | toddler | preschool | school_age`), `created_at`, `updated_at`.
- **Child Safety**: Explicitly excludes medical records, allergies, diagnoses, medications, immunization logs, exact date of birth, government IDs, and photos.
- **Integrity & Access**: `guard_child_changes()` (`trg_children_guard`, added in [20261211000000_security_audit_fixes.sql](../supabase/migrations/20261211000000_security_audit_fixes.sql)) binds `parent_id` and normalizes `created_at` on non-admin inserts and keeps both immutable on update. Full CRUD is restricted strictly to the owning parent (`parent_id = auth.uid()`). Providers can read only children with `'requested'` or `'accepted'` bookings at their own centers (`provider_has_active_child_booking`); admins have read oversight.

### 3.4 `public.provider_profiles`
Provider organization profile and admin verification gate (`user_id` UNIQUE FK -> `profiles(id)`).
- **Columns**: `id` (PK), `user_id` (UNIQUE FK), `organization_name`, `bio`, `license_number`, `verification_status` (default `'pending'`), `verified_at`, `verified_by` (FK -> `admin_users`), `rejection_reason`, `created_at`, `updated_at`.
- **Enforcement**: `guard_provider_profile_changes()` normalizes `created_at` on insert, locks `user_id` and `created_at` on update, and blocks non-admins from modifying verification fields. Moving away from `'approved'` automatically unpublishes all associated `daycare_centers`. If a non-admin provider with `verification_status IN ('approved', 'under_review')` alters `organization_name` or `license_number`, the trigger resets `verification_status` to `'pending'`, clears `verified_at`, `verified_by`, and `rejection_reason`, unpublishes all associated `daycare_centers`, and `notify_provider_verification_change()` records a re-verification notification when downgraded from `'approved'`.

### 3.5 `public.daycare_centers`
Physical 24×7 childcare centers operated by a provider (`provider_id` -> `provider_profiles(id)`).
- **Columns**: `id` (PK), `provider_id` (FK), `name`, `slug` (UNIQUE), `description`, `address_line1`, `address_line2`, `city`, `state`, `postal_code`, `country`, `latitude`, `longitude`, `contact_phone`, `contact_email`, `is_24_7`, `min_age_months`, `max_age_months`, `total_capacity` (1–500), `is_published` (default `false`), `created_at`, `updated_at`.
- **Publish & Capacity Gates**: `guard_daycare_center_publish()` rejects `is_published = true` unless `provider_profiles.verification_status = 'approved'`, and blocks reducing `total_capacity` below any existing slot capacity or current peak unified occupancy.

### 3.6 `public.caregivers`
Public-facing caregiver roster scoped to a daycare center (`center_id` -> `daycare_centers(id)`).
- **Columns**: `id` (PK), `center_id` (FK), `display_name`, `title`, `bio`, `years_experience`, `certifications`, `languages`, `is_background_checked` (default `false`), `is_active`, `created_at`, `updated_at`.
- **Safety**: `guard_caregiver_changes()` ensures only admins can set `is_background_checked = true`. No personal PII (home address, SSN, private IDs) is stored.

### 3.7 `public.provider_documents`
Metadata for private verification files stored in the private `provider-documents` Supabase Storage bucket.
- **Columns**: `id` (PK), `provider_id` (FK), `center_id`, `caregiver_id`, `document_type`, `storage_bucket` (`'provider-documents'`), `storage_path` (UNIQUE), `original_filename`, `mime_type`, `file_size_bytes` (<= 10 MiB), `verification_status`, `reviewed_by`, `reviewed_at`, `reviewer_notes`, `expires_at`, `created_at`, `updated_at`.
- **Ownership & Review Locking**: `guard_provider_document_changes()` verifies `center_id` / `caregiver_id` belong to `provider_id`, blocks path traversal (`..` or `//`), requires `storage_path` to begin with `<auth.uid()>/`, normalizes `created_at` on insert, keeps `provider_id`, `storage_bucket`, `storage_path`, and `created_at` immutable, and restricts review fields (`verification_status`, `reviewed_by`, `reviewed_at`, `reviewer_notes`) to admins.
- **Metadata & Storage Protection (`20261211000000_security_audit_fixes.sql`)**:
  - Non-admin providers cannot alter `document_type`, `center_id`, `caregiver_id`, `original_filename`, `mime_type`, `file_size_bytes`, or `expires_at` when `verification_status` is `'under_review'`, `'approved'`, or `'suspended'`.
  - Edits while `'pending'` are allowed; edits while `'rejected'` remain allowed for resubmission and automatically reset `verification_status` to `'pending'` while clearing `reviewed_by`, `reviewed_at`, and `reviewer_notes`.
  - Storage RLS policies `storage_provider_docs_insert`, `storage_provider_docs_update`, and `storage_provider_docs_delete` invoke `public.can_modify_provider_storage_object(text)` (`SECURITY DEFINER`, `SET search_path = ''`, restricted to `authenticated`) to block providers from overwriting or deleting `storage.objects` files linked to `'under_review'`, `'approved'`, or `'suspended'` document records. When resubmitting a `'rejected'` document at the same storage path, replace the Storage file first while status is `'rejected'` before updating `provider_documents` metadata.

### 3.8 `public.pricing_plans`
Hourly, daily, and monthly pricing options per center (`center_id` -> `daycare_centers(id)`).
- **Columns**: `id` (PK), `center_id` (FK), `name`, `billing_unit` (`hourly | daily | monthly`), `price_cents` (`> 0`), `currency`, `age_group`, `included_hours_per_month` (`NULL` unless `billing_unit = 'monthly'`), `is_active`, `created_at`, `updated_at`.
- **Reference Integrity**: `guard_pricing_plan_changes()` (`trg_pricing_plans_guard`) normalizes `created_at` on non-admin inserts, keeps `created_at` immutable on update, and prevents modifying `center_id`, `billing_unit`, or `age_group` once the plan is referenced by any `bookings` or `subscriptions` record.

### 3.9 `public.availability_slots`
Discrete hourly or daily capacity windows at a center (`center_id` -> `daycare_centers(id)`).
- **Columns**: `id` (PK), `center_id` (FK), `slot_type` (`hourly | daily`), `starts_at`, `ends_at`, `capacity` (`> 0`), `booked_count` (`0 <= booked_count <= capacity`), `is_active`, `created_at`, `updated_at`.
- **Constraints & Guards**: `ends_at > starts_at`, `UNIQUE (center_id, slot_type, starts_at, ends_at)`, `capacity <= daycare_centers.total_capacity`, and `guard_availability_slot_changes()` normalizes/locks `created_at`, blocks direct client manipulation of `booked_count` via `pg_trigger_depth()`, and forbids changing `slot_type`, `starts_at`, or `ends_at` when `booked_count > 0` (while preserving `is_active = false` deactivation to pause new bookings).

### 3.10 `public.subscriptions`
Monthly childcare subscriptions linking `parent_id`, `child_id`, `center_id`, and a monthly `pricing_plan_id`.
- **Columns**: `id` (PK), `parent_id`, `child_id`, `center_id`, `pricing_plan_id`, `status` (`pending | active | paused | cancelled | expired`), `payment_status` (`unpaid_phase1 | offline_settled`), `monthly_price_cents`, `currency`, `current_period_start`, `current_period_end`, `approved_by`, `approved_at`, `approval_notes`, `cancelled_at`, `cancellation_reason`, `created_at`, `updated_at`.
- **Constraints & Guards**:
  - `chk_subscriptions_period_max_35_days`: enforces `current_period_end > current_period_start AND current_period_end <= current_period_start + interval '35 days'`.
  - `chk_subscriptions_pending_not_paid`: while `status = 'pending'`, `payment_status` MUST be `'unpaid_phase1'` and `approved_by`/`approved_at` MUST be `NULL`.
  - Partial unique index `idx_subscriptions_one_open_per_child_center`: at most one `pending | active | paused` subscription per `(child_id, center_id)`.
  - `guard_subscription_changes()` enforces non-admin insert start dates within `[now() - 5 minutes, now() + 90 days]`, normalizes `created_at`, locks immutable core columns (including `created_at`), blocks `payment_status` / `approval_notes` changes by parents or self-providers, prevents modifying `cancelled_at` outside genuine `-> 'cancelled'` transitions (normalizing non-admin cancellations to `now()`), and blocks `cancellation_reason` edits prior to cancellation.
  - `create_monthly_subscription()` rejects invalid `p_period_end` arguments (`<= v_period_start` or `> 35 days`) and authoritatively derives `current_period_end := v_period_start + interval '1 month'` server-side.
  - Client `DELETE` is revoked and denied via RLS.

### 3.11 `public.bookings`
Hourly, daily, and monthly-backed bookings linking `parent_id`, `child_id`, `center_id`, `pricing_plan_id`, and `slot_id` / `subscription_id`.
- **Columns**: `id` (PK), `parent_id`, `child_id`, `center_id`, `slot_id`, `pricing_plan_id`, `subscription_id`, `booking_type` (`hourly | daily | monthly`), `status` (`requested | accepted | rejected | cancelled | completed`), `payment_status` (`unpaid_phase1 | offline_settled`), `post_completion_contact_authorized` (default `false`), `starts_at`, `ends_at`, `total_price_cents`, `currency`, `parent_notes`, `provider_notes`, `status_changed_at`, `status_changed_by`, `created_at`, `updated_at`.
- **Constraints & Guards**: `chk_bookings_time_range`, `chk_bookings_type_refs`, and `chk_bookings_post_completion_auth` (`post_completion_contact_authorized` can only be `true` when `status = 'completed'`). `handle_booking_insert_and_capacity()` and `handle_booking_update_and_capacity()` normalize/lock `created_at`, block direct edits to `status_changed_at` / `status_changed_by` when `status` does not change, restrict `'offline_settled'` transitions strictly to `'accepted'` or `'completed'` bookings (forbidden on `'requested'` / `'rejected'`), and restrict `'accepted' -> 'completed'` strictly to the center provider (non-parent: `v_is_provider AND NOT v_is_parent`) or an admin, while preserving parent cancellation workflows. Client `DELETE` is revoked and denied via RLS.

### 3.12 `public.reviews`
Post-completion reviews (`booking_id` UNIQUE FK -> `bookings(id)`).
- **Columns**: `id` (PK), `booking_id` (UNIQUE FK), `parent_id`, `center_id`, `rating` (1–5), `comment`, `is_published`, `created_at`, `updated_at`.
- **Integrity**: Requires a `'completed'` booking owned by the parent at `center_id`; admin-moderated reviews (`is_published = false`) cannot be republished by parents.

### 3.13 `public.notifications`
User-scoped notifications (`user_id` -> `profiles(id)`).
- **Columns**: `id` (PK), `user_id`, `type`, `title`, `body`, `related_booking_id`, `related_center_id`, `is_read`, `read_at`, `created_at`, `updated_at`.
- **Integrity**: Clients cannot forge notifications (`INSERT` restricted to `is_admin()` and `SECURITY DEFINER` triggers); recipients can update only `is_read` / `read_at`.

---

## 4. Parent Contact Privacy Architecture

Providers never receive blanket access to `public.profiles`:
1. **`profiles` Table Isolation**: `profiles_select_policy` permits reads strictly for `(SELECT auth.uid()) = id OR public.is_admin()`. Parent `city`, `avatar_url`, `role`, and `phone` remain hidden from all providers across all tables.
2. **Scoped Contact RPC (`public.get_booking_parent_contact`)**:
   - Returns **only** `(booking_id, parent_full_name, parent_phone)`.
   - Verifies the caller is the center owner (`owns_center(b.center_id)`) or an admin (`is_admin()`).
   - **Denies access** for `'requested'`, `'rejected'`, and `'cancelled'` bookings so providers cannot harvest parent phone numbers from unaccepted requests.
   - Permits access only when `b.status = 'accepted'`, or when `b.status = 'completed'` **and** the parent (or admin) explicitly opted in via `bookings.post_completion_contact_authorized = true` (using `authorize_completed_booking_contact()`).

---

## 5. Unified Physical Capacity Model & Attendance Assumptions

### Problem Addressed
Checking only `availability_slots.booked_count < availability_slots.capacity` allows two independent overbooking vectors:
1. Active monthly subscribers plus hourly/daily drop-in bookings concurrently exceeding `daycare_centers.total_capacity`.
2. Overlapping `hourly` and `daily` slots summing past `daycare_centers.total_capacity`.

### Attendance Schedule Assumptions
1. **Standing Monthly Seat Assumption**: Every `active` monthly subscription (`subscriptions.status = 'active'`) guarantees **1 physical childcare seat** for that child across the entire subscription window `[current_period_start, current_period_end)` because 24×7 monthly care grants continuous access unless paused/cancelled.
2. **Pending Requests Non-Blocking**: `pending` monthly subscriptions await provider/admin review and **do not** lock physical capacity until approved (`pending -> active`), preventing unapproved spam requests from exhausting center seats.
3. **Monthly Session Bookings Do Not Double-Count**: When a child with an `active` monthly subscription books a session (`booking_type = 'monthly'`), that child is already accounted for within the center's `active` subscription seat count. If a `slot_id` is attached, it still checks `slot.booked_count < slot.capacity` (respecting room/slot limits) and `included_hours_per_month` (when set), without counting the child twice against `total_capacity`.
4. **Drop-In Seat Reservation**: Every `'hourly'` or `'daily'` booking in `'requested'` or `'accepted'` status consumes **1 physical seat** during `[starts_at, ends_at)` in addition to incrementing its `availability_slots.booked_count`. Seats are released atomically upon `'rejected'` or `'cancelled'`.

### Mathematical Invariant & Transactional Enforcement
For any center $c$ and any instant $t$ within a candidate interval $[W_{\text{start}}, W_{\text{end}})$:

$$\text{ActiveMonthlySubscriptions}(c, t) + \text{OpenDropInBookings}(c, t) \le \text{daycare\_centers.total\_capacity}$$

Because interval occupancy changes only at interval start timestamps, `public.get_center_peak_occupancy(center_id, window_start, window_end)` evaluates total occupancy at `window_start` and every overlapping active subscription or open drop-in booking start time inside `[window_start, window_end)`.

### Deterministic Row-Lock Hierarchy (Deadlock-Free)
All capacity-mutating transactions acquire row locks in strict top-down order across [20261210000000_initial_schema.sql](../supabase/migrations/20261210000000_initial_schema.sql) and [20261211000000_security_audit_fixes.sql](../supabase/migrations/20261211000000_security_audit_fixes.sql):
1. `public.subscriptions` (`FOR UPDATE`) — acquired first by `UPDATE public.subscriptions` / `transition_subscription_status()`, and acquired before `daycare_centers` in `handle_booking_insert_and_capacity()` for `'monthly'` bookings to prevent AB-BA deadlocks between concurrent subscription updates and monthly bookings.
2. `public.daycare_centers` (`FOR UPDATE`) — serializes capacity checks per center without blocking other centers (also acquired first during new subscription inserts before `children`).
3. `public.children` (`FOR UPDATE`) — serializes overlap checks for the child (`tstzrange(..., '[)') && ...`).
4. `public.availability_slots` (`FOR UPDATE`, if `slot_id IS NOT NULL`) — updates `booked_count` atomically (`+1` on insert, `-1` on reject/cancel).

---

## 6. Phase 1 Payment Scope & Approval Workflow

Online payment gateways (Stripe, checkout sessions, card charges) are **outside Phase 1 scope**:
- New `subscriptions` always initialize with `status = 'pending'`, `payment_status = 'unpaid_phase1'`, `approved_by = NULL`, and `approved_at = NULL`. Database constraint `chk_subscriptions_pending_not_paid` guarantees a pending subscription can never carry `offline_settled` or approval metadata.
- While `'pending'`, parents cannot book `booking_type = 'monthly'` sessions (`guard` requires `status = 'active'`).
- A verified center provider (excluding self-approval if the provider somehow matches `parent_id`) or admin approves a subscription using `public.transition_subscription_status(subscription_id, 'active', notes, payment_status)`:
  - Re-validates unified peak capacity under `FOR UPDATE` lock on `daycare_centers`.
  - Records `approved_by` and `approved_at`.
  - Defaults `payment_status` to `'unpaid_phase1'` (with `'offline_settled'` available only to providers/admins when arranged offline—never claiming online payment capture).
- When an `'active'` subscription moves to `'paused'`, `'cancelled'`, or `'expired'`, `notify_subscription_events()` automatically cancels future `'requested'` / `'accepted'` monthly bookings under that subscription and releases any attached slot seats.

---

## 7. Role-Permission Matrix

| Resource | Unauthenticated (`anon`) | Parent | Unverified Provider | Verified Provider | Admin (`admin_users`) |
| --- | --- | --- | --- | --- | --- |
| `profiles` | None | `SELECT` / `UPDATE` own (no `role` change; no `INSERT`/`DELETE`) | `SELECT` / `UPDATE` own | `SELECT` / `UPDATE` own (no access to parent rows) | `SELECT` / `UPDATE` all |
| `get_booking_parent_contact()` | Denied | Denied | Denied | `parent_full_name`, `parent_phone` ONLY on own center's `accepted` or parent-authorized `completed` bookings | Allowed on accepted / authorized completed bookings |
| `admin_users` | None | Own row check only (`false`) | Own row check only (`false`) | Own row check only (`false`) | Own row check only (`SELECT`; writes via privileged SQL only) |
| `children` | None | Full CRUD on own children | None (unless active booking exists) | `SELECT` only for `requested`/`accepted` bookings at own center | `SELECT` all |
| `provider_profiles` | None | Read/create own onboarding only | Read/insert/update own (`pending` only) | Read/update own (cannot alter verification) | Full read/verify/suspend |
| `daycare_centers` | Read published + verified only | Read published + verified only | CRUD drafts only (`is_published = false`) | CRUD own centers + publish (`is_published = true`) | Read/update/delete all |
| `caregivers` | Read active on published verified centers | Read active on published verified centers | CRUD on own draft centers (`is_background_checked = false`) | CRUD on own centers (`is_background_checked` admin-only) | Full CRUD + background-check verification |
| `provider_documents` | None | None | Read/insert/delete own (`pending`/`rejected`) | Read/insert/delete own (`pending`/`rejected`) | Read/review/delete all |
| `pricing_plans` | Read active on published verified centers | Read active on published verified centers | CRUD on own draft centers | CRUD on own centers | Full CRUD |
| `availability_slots` | Read active on published verified centers | Read active on published verified centers | CRUD on own draft centers | CRUD on own centers (`DELETE` only if `booked_count = 0`) | Full CRUD |
| `subscriptions` | None | Read/request/cancel own | None (no published centers) | Read + approve/pause/cancel for own centers | Read/approve/pause/cancel/expire all |
| `bookings` | None | Read/request/cancel own + post-completion opt-in | None (no published centers) | Read + accept/reject/complete/cancel for own centers | Read/update all (no client `DELETE`) |
| `reviews` | Read published on published centers | Read published + CRUD own completed booking review | Read own centers' reviews | Read own centers' reviews | Read/moderate/delete all |
| `notifications` | None | Read/mark-read/delete own | Read/mark-read/delete own | Read/mark-read/delete own | Full CRUD |
| Storage `provider-documents` | None | None | Read/write own `<uid>/*` folder | Read/write own `<uid>/*` folder | Read/manage all objects |

---

## 8. Least-Privilege Database & RPC Permissions

- **Table Grants**:
  - `anon` receives `SELECT` **only** on public catalog tables (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`), further filtered by RLS to published, verified, active rows. Zero `INSERT`/`UPDATE`/`DELETE` grants exist for `anon`.
  - `authenticated` receives zero `DELETE` privileges on `profiles`, `admin_users`, `subscriptions`, and `bookings` (preserving audit history), and zero `INSERT` privileges on `profiles` and `admin_users`.
- **Function `EXECUTE` Grants**:
  - **Revoked from `PUBLIC`, `anon`, and `authenticated`**: all 21 trigger functions (`set_updated_at`, `handle_new_user`, `guard_child_changes`, `guard_pricing_plan_changes`, remaining `guard_*`, `notify_*`, `handle_booking_*`) and internal capacity helper `get_center_peak_occupancy()`.
  - **Revoked from `PUBLIC` and `anon`, granted to `authenticated` only**:
    - RLS & Storage ownership/identity helpers: `is_admin()`, `owns_provider_profile()`, `owns_center()`, `provider_has_active_child_booking()`, `has_provider_profile()`, `can_modify_provider_storage_object()` (every helper uses `SET search_path = ''` and checks strictly against `(SELECT auth.uid())`).
    - Transactional RPCs: `create_booking()`, `transition_booking_status()`, `authorize_completed_booking_contact()`, `get_booking_parent_contact()`, `create_monthly_subscription()`, `transition_subscription_status()`.
  - **Granted to `anon, authenticated` (revoked from `PUBLIC`)**: read-only public catalog boolean helpers `is_provider_verified()` and `is_center_publicly_visible()`.

---

## 9. First-Admin & Subsequent Admin Provisioning Procedure

Admin privileges **cannot** be requested during public signup or injected via `user_metadata`:
- `public.user_role` allows only `'parent'` and `'provider'`.
- `handle_new_user()` explicitly maps any `'admin'` signup metadata to `'parent'`.
- `public.admin_users` rejects all `anon` and `authenticated` writes via both `REVOKE` and `WITH CHECK (false)` RLS policies.

### Bootstrap Procedure (Supabase SQL Editor / Privileged `postgres` Session)
1. Have the designated administrator create their account via standard Supabase Auth (or Dashboard **Invite User**) and verify their email.
2. Locate their `auth.users.id` in the Supabase SQL Editor (running as `postgres` / `supabase_admin`):
   ```sql
   SELECT id, email, created_at
   FROM auth.users
   WHERE email = 'admin@littlesteps.example';
   ```
3. Provision the initial admin row explicitly inside a transaction:
   ```sql
   BEGIN;

   INSERT INTO public.admin_users (user_id, is_active, granted_by, notes)
   VALUES (
     '<ADMIN_USER_UUID>'::uuid,
     true,
     '<ADMIN_USER_UUID>'::uuid,
     'Initial Phase 1 platform administrator bootstrap'
   );

   COMMIT;
   ```
4. Verify in a rolled-back test session that `public.is_admin()` returns `true` for `<ADMIN_USER_UUID>` and `false` for non-admin accounts.
5. **Subsequent Admins**: Provision additional admins only through audited SQL migrations or a restricted server-side CLI/runbook using `granted_by` set to the sponsoring admin UUID. Never ship `SUPABASE_SERVICE_ROLE_KEY` in Next.js client code or public API routes.
