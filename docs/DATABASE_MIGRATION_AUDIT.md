# Little Steps — Complete Database Migration, Schema & Auth Audit

**Audit Date**: 2026-12-11  
**Project Root**: `c:\Users\satya\Projects\little-steps`  
**Audit Scope**: All Supabase migrations, local CLI/Docker status, connected hosted project (`NEXT_PUBLIC_SUPABASE_URL`), authentication role resolution, triggers, grants, Storage bucket policies, and Row Level Security (RLS).

---

## 1. Existing Migration Inventory

Three migrations now exist in `supabase/migrations/` in strict chronological order (`supabase/config.jsonc` configures migrations cleanly; no `supabase/config.toml` file exists because Supabase CLI `3.6.0` uses JSONC):

| Order | Migration File | Purpose | Status on Remote (`yuscgllxhpmkexsppiin`) | Status Locally (`127.0.0.1:54322`) |
| --- | --- | --- | --- | --- |
| 1 | `supabase/migrations/20261210000000_initial_schema.sql` | 10 custom enums, 13 `public` tables, 30 indexes, 7 RLS/domain `SECURITY DEFINER` helpers, `handle_new_user()` trigger on `auth.users`, integrity/notification triggers, 6 transactional RPCs, least-privilege `REVOKE`/`GRANT` rules, RLS activation & policies across all 13 tables, private `provider-documents` Storage bucket + Storage RLS policies | **PENDING** (0 tables present in schema cache) | Docker daemon offline (`ECONNREFUSED 127.0.0.1:54322`); previously verified during Phase 1 local setup (`migration up --local`) |
| 2 | `supabase/migrations/20261211000000_security_audit_fixes.sql` | Adds 35-day subscription period `CHECK`, `can_modify_provider_storage_object(text)` Storage guard, `created_at` immutability across child/provider/center/caregiver/document/plan/slot/subscription/booking/review triggers, referenced `pricing_plans` protection, provider identity change re-verification reset, `availability_slots` lock after `booked_count > 0`, deadlock lock-ordering standardization (`subscriptions -> daycare_centers -> children -> availability_slots`), server-derived 1-month subscription end date | **PENDING** | Docker daemon offline (cannot run live `db lint --local` against stopped container) |
| 3 | `supabase/migrations/20261212000000_backfill_missing_auth_profiles.sql` | **New minimal incremental migration**: Backfills missing `public.profiles` rows for any `auth.users` created before `trg_on_auth_user_created` existed (`parent`/`provider` only, never `admin`) and issues `NOTIFY pgrst, 'reload schema';` | **PENDING** (must run cleanly right after migrations 1 & 2) | Ready in repository; unexecuted |

> No existing historical migration (`20261210000000` or `20261211000000`) was modified or rewritten.

---

## 2. Expected Database Schema (10 Enums, 13 Tables, Storage Bucket)

### Custom PostgreSQL Enums (`20261210000000_initial_schema.sql`)
- `public.user_role`: `'parent'`, `'provider'` *(never includes `'admin'`)*
- `public.verification_status`: `'pending'`, `'under_review'`, `'approved'`, `'rejected'`, `'suspended'`
- `public.document_type`: `'government_id'`, `'childcare_license'`, `'background_check'`, `'first_aid_certification'`, `'safety_inspection'`, `'insurance_certificate'`, `'other'`
- `public.slot_type`: `'hourly'`, `'daily'`
- `public.pricing_billing_unit`: `'hourly'`, `'daily'`, `'monthly'`
- `public.booking_type`: `'hourly'`, `'daily'`, `'monthly'`
- `public.booking_status`: `'requested'`, `'accepted'`, `'rejected'`, `'cancelled'`, `'completed'`
- `public.subscription_status`: `'pending'`, `'active'`, `'paused'`, `'cancelled'`, `'expired'`
- `public.phase1_payment_status`: `'unpaid_phase1'`, `'offline_settled'`
- `public.notification_type`: `'booking_requested'`, `'booking_accepted'`, `'booking_rejected'`, `'booking_cancelled'`, `'booking_completed'`, `'subscription_created'`, `'subscription_updated'`, `'provider_verified'`, `'provider_rejected'`, `'document_reviewed'`, `'review_received'`, `'system'`

### All 13 Expected `public` Tables

| # | Table | Primary Key | Key Columns Needed by App & Domain | Remote (`yuscgllxhpmkexsppiin`) | Local (`127.0.0.1:54322`) |
| --- | --- | --- | --- | --- | --- |
| 1 | `public.admin_users` | `user_id` (`auth.users.id`) | `is_active`, `granted_by`, `notes`, timestamps | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 2 | `public.availability_slots` | `id` | `center_id`, `slot_type`, `starts_at`, `ends_at`, `capacity`, `booked_count`, `is_active` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 3 | `public.bookings` | `id` | `parent_id`, `child_id`, `center_id`, `slot_id`, `pricing_plan_id`, `subscription_id`, `booking_type`, `status`, `payment_status`, `post_completion_contact_authorized`, `starts_at`, `ends_at`, `total_price_cents` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 4 | `public.caregivers` | `id` | `center_id`, `display_name`, `title`, `bio`, `years_experience`, `certifications`, `languages`, `is_background_checked`, `is_active` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 5 | `public.children` | `id` | `parent_id`, `first_name`, `age_group` (no medical/DOB/PII fields) | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 6 | `public.daycare_centers` | `id` | `provider_id`, `name`, `slug`, `address_line1`, `city`, `state`, `postal_code`, `total_capacity`, `is_published`, `is_24_7` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 7 | `public.notifications` | `id` | `user_id`, `type`, `title`, `body`, `related_booking_id`, `related_center_id`, `is_read`, `read_at` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 8 | `public.pricing_plans` | `id` | `center_id`, `name`, `billing_unit`, `price_cents`, `currency`, `age_group`, `included_hours_per_month`, `is_active` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 9 | `public.profiles` | `id` (`auth.users.id`) | `role`, `full_name`, `phone`, `avatar_url`, `city`, `created_at`, `updated_at` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 10 | `public.provider_documents` | `id` | `provider_id`, `center_id`, `caregiver_id`, `document_type`, `storage_bucket`, `storage_path`, `verification_status`, `reviewed_by`, `reviewed_at` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 11 | `public.provider_profiles` | `id` | `user_id`, `organization_name`, `bio`, `license_number`, `verification_status`, `verified_at`, `verified_by`, `rejection_reason` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 12 | `public.reviews` | `id` | `booking_id` (UNIQUE), `parent_id`, `center_id`, `rating`, `comment`, `is_published` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |
| 13 | `public.subscriptions` | `id` | `parent_id`, `child_id`, `center_id`, `pricing_plan_id`, `status`, `payment_status`, `current_period_start`, `current_period_end`, `approved_by`, `approved_at` | Missing (`PGRST205`) | Offline (`ECONNREFUSED`) |

- **Storage Bucket**: Private `provider-documents` (`public = false`, `10485760` bytes limit, `application/pdf`, `image/jpeg`, `image/png`, `image/webp`). Built-in PostgreSQL 17 `gen_random_uuid()` and Supabase Storage `storage.foldername()` are used; no additional custom extensions are required.

---

## 3. Actual Local Database State

- `npx --no-install supabase --version` reported `3.6.0`.
- `npx --no-install supabase db lint --local --fail-on error` failed to connect with `DbConnectError: connect ECONNREFUSED 127.0.0.1:54322` because Docker Engine (`//./pipe/docker_engine`) is stopped on the host machine.
- Local migration verification remains **BLOCKED** until Docker Desktop and `supabase start` are available.

---

## 4. Hosted Project Identity Verification

- `.env.local` defines only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishab...`). No service-role secret is stored in `.env.local`.
- `NEXT_PUBLIC_SUPABASE_URL` resolves to project reference **`yuscgllxhpmkexsppiin`** (`yuscgllxhpmkexsppiin.supabase.co`).
- `supabase/.temp/project-ref` does **not** exist: the local Supabase CLI is **not linked** to any remote project (`supabase migration list --linked` was skipped per read-only rules).
- Read-only Auth probe (`GET /auth/v1/settings`) returned `200 OK` (`external.email = true`, `disable_signup = false`, `mailer_autoconfirm = false`).
- **Action to confirm in Supabase Dashboard**: Ensure your SQL Editor browser tab URL is `https://supabase.com/dashboard/project/yuscgllxhpmkexsppiin` before applying migrations. Both the Next.js error (`PGRST205`) and your SQL Editor `No rows returned` result match the exact same cause: zero migrations have been executed on `yuscgllxhpmkexsppiin`.

---

## 5. Hosted Migration History

- Not directly queryable without a linked Supabase CLI session or privileged SQL session (`anon`/publishable key correctly has zero access to `supabase_migrations.schema_migrations`).
- Read-only PostgREST `OPTIONS` / `GET /rest/v1/` OpenAPI check returned zero `public` paths (`openApiPaths: []`), and all 13 `GET /rest/v1/<table>` checks returned `404 PGRST205`.

---

## 6. Missing Tables, Missing Rows & Code-Schema Alignment

- **Remote Schema Gap**: All **13 tables**, **10 enums**, **functions**, **triggers**, **RLS policies**, and the **`provider-documents` Storage bucket** are currently missing from `yuscgllxhpmkexsppiin` because migrations were never applied remotely.
- **Orphaned Pre-Migration `auth.users` Risk Fixed**: Since user sign-in already reached PostgreSQL role resolution via a valid `auth.users` session (`"Supabase Auth verified your session, but the PostgreSQL tables (profiles, provider_profiles, admin_users) are missing"`), applying only `20261210000000` + `20261211000000` would install `trg_on_auth_user_created` for *future* signups while leaving any *pre-existing* `auth.users` account without a `public.profiles` row (trapping them as `"unassigned"`). Migration `20261212000000_backfill_missing_auth_profiles.sql` resolves this safely.
- **Codebase Alignment Verified**:
  - `lib/auth/roles.ts`: queries exact table/column names on `admin_users`, `profiles`, and `provider_profiles`.
  - `features/parent/actions.ts`: updates only `full_name`, `phone`, `city` on `profiles` (preserving immutable `id`, `created_at`, `role`).
  - `features/provider/actions.ts`: inserts/updates only `user_id`, `organization_name`, `license_number`, `bio` on `provider_profiles` (`verification_status` remains `'pending'`/`admin`-controlled).

---

## 7. RLS Audit Summary

- All 13 `public` tables enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and explicitly `REVOKE ALL` from `PUBLIC, anon, authenticated` before granting minimum required privileges.
- `anon` receives read-only `SELECT` exclusively on published, verified, active catalog records (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`), with zero write access.
- Sensitive PII tables (`profiles`, `admin_users`, `children`, `provider_profiles`, `provider_documents`, `bookings`, `subscriptions`, `notifications`) allow zero `anon` reads.
- `20261211000000_security_audit_fixes.sql` remains intact: document metadata/storage overwrite/deletion lock while `under_review`/`approved`/`suspended`, 35-day max subscription period + start-date bounds, `availability_slots` schedule lock when `booked_count > 0`, `bookings` audit field & settlement guards, `created_at` immutability, referenced `pricing_plans` lock, and provider identity re-verification reset.

---

## 8. Relationship Audit

- `profiles.id -> auth.users(id) ON DELETE CASCADE` (1:1).
- `admin_users.user_id -> auth.users(id) ON DELETE CASCADE` (isolated allowlist).
- `provider_profiles.user_id -> profiles(id) ON DELETE CASCADE` (`UNIQUE`).
- `children.parent_id -> profiles(id) ON DELETE CASCADE` (owning parent isolated).
- `daycare_centers.provider_id -> provider_profiles(id) ON DELETE CASCADE`.
- `caregivers.center_id`, `pricing_plans.center_id`, `availability_slots.center_id` -> `daycare_centers(id) ON DELETE CASCADE`.
- `bookings` / `subscriptions` -> `ON DELETE RESTRICT` on `pricing_plans`, `availability_slots`, and `subscriptions` to prevent orphaned reservation history and slot count drift.
- Cross-center references inside `provider_documents` (`center_id`, `caregiver_id`), `bookings`, and `subscriptions` are validated by `BEFORE INSERT OR UPDATE` triggers.

---

## 9. Authentication & Role Initialization Audit

- **`lib/supabase/proxy.ts` + `proxy.ts`**: Refreshes cookies via `supabase.auth.getClaims()` and redirects unauthenticated callers away from `/parent*`, `/provider*`, `/admin*` to `/login?next=...`.
- **`lib/auth/roles.ts`**: Never reads `user_metadata` for roles. Queries `public.admin_users` -> `public.provider_profiles` -> `public.profiles` strictly under verified caller session and fails closed on `PGRST205` / `42P01` (`schemaStatus = "missing_schema"`).
- **`handle_new_user()` trigger**: Automatically creates `public.profiles` on `auth.users` insert; maps `"intended_role" = "provider"` -> `'provider'`, everything else -> `'parent'`, **never `'admin'`**.
- **Provider workflow**: Auth succeeds immediately on verified email; `provider_profiles` starts as `'pending'` and stays separate from approval (`guard_daycare_center_publish()` still requires `'approved'` to publish).
- **Admin provisioning**: Impossible via public signup or `profiles.role`; requires privileged SQL insert into `public.admin_users` (`is_active = true`).

---

## 10. Trigger & Function Audit

- Every `SECURITY DEFINER` function pins `SET search_path = ''`, qualifies all schema references (`public.*`), and validates `(SELECT auth.uid())` / `public.is_admin()`.
- All 21 trigger functions + internal `get_center_peak_occupancy()` revoke `EXECUTE` from `PUBLIC, anon, authenticated`.
- Authenticated-only helpers and transactional RPCs revoke `EXECUTE` from `PUBLIC, anon` and grant strictly to `authenticated`.
- Public catalog predicates (`is_provider_verified`, `is_center_publicly_visible`) grant `EXECUTE` strictly to `anon, authenticated` (revoked from `PUBLIC`).

---

## 11. Security Findings

1. **No RLS weakenings or hardcoded secrets found.** Fail-closed authorization worked as engineered when tables were missing (`"Database role schema not initialized"` rather than falsely trusting auth cookies alone).
2. **Pre-migration `auth.users` gap discovered & repaired cleanly** via `20261212000000_backfill_missing_auth_profiles.sql` so accounts created while migrations were pending receive safe non-admin `profiles` rows instead of staying `"unassigned"`.
3. **Environment distinction**: Local `supabase/config.jsonc` sets `enable_confirmations = false`, whereas hosted project `yuscgllxhpmkexsppiin` has `mailer_autoconfirm = false` (real email confirmation required on `/auth/callback`).

---

## 12. Pending Migrations

Apply in exact timestamp order against `yuscgllxhpmkexsppiin`:
1. `supabase/migrations/20261210000000_initial_schema.sql`
2. `supabase/migrations/20261211000000_security_audit_fixes.sql`
3. `supabase/migrations/20261212000000_backfill_missing_auth_profiles.sql`

---

## 13. Exact Safe Hosted Migration Procedure

Verify in browser that you are inside project **`yuscgllxhpmkexsppiin`** (`https://supabase.com/dashboard/project/yuscgllxhpmkexsppiin`), then use **either** Option A (recommended via CLI) or Option B (Dashboard SQL Editor):

### Option A — Supabase CLI (`supabase link` + `supabase db push --dry-run` + `supabase db push`)
```powershell
npx --no-install supabase login
npx --no-install supabase link --project-ref yuscgllxhpmkexsppiin
npx --no-install supabase migration list --linked
npx --no-install supabase db push --dry-run
npx --no-install supabase db push
```
*(Confirm that `--dry-run` lists ONLY the 3 pending migrations above before typing `Y` to `supabase db push`.)*

### Option B — Supabase Dashboard SQL Editor (Manual Exact Order)
1. Open SQL Editor inside project **`yuscgllxhpmkexsppiin`**.
2. Execute `supabase/migrations/20261210000000_initial_schema.sql` cleanly from start to finish.
3. Execute `supabase/migrations/20261211000000_security_audit_fixes.sql` cleanly.
4. Execute `supabase/migrations/20261212000000_backfill_missing_auth_profiles.sql` cleanly.

### Post-Migration Verification SQL (Read-Only in SQL Editor)
```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

SELECT id, role, full_name, created_at
FROM public.profiles
ORDER BY created_at DESC;
```
Confirm all **13** tables appear and any pre-existing test user now has a row in `public.profiles`.

### Auth URL Configuration (Supabase Dashboard -> Authentication -> URL Configuration)
- Set **Site URL**: `http://localhost:3000` (or production URL).
- Add **Redirect URLs**: `http://localhost:3000/auth/callback` (and production `/auth/callback`).

---

## 14. Risks & Rollback Considerations

- **No Destructive Operations**: All three pending migrations only create new objects or backfill missing `public.profiles` rows (`ON CONFLICT (id) DO NOTHING`); zero tables, rows, or `auth.users` records are dropped or truncated.
- **Storage Policy Requirement**: Running as Supabase `postgres` role via CLI `db push` or Dashboard SQL Editor is required for `storage.buckets` insert and `storage.objects` policy creation.
- **Clean Rollback Plan**: Because project `yuscgllxhpmkexsppiin` currently has zero `public` tables from this schema (`404 PGRST205`), keep an automatic Supabase pre-migration point-in-time snapshot/backup notice if needed; avoid running `db reset` if any `auth.users` test/real rows should be preserved.

---

## 15. Final Status

- **Root Cause Positively Identified**: `PASS` (zero tables applied on `yuscgllxhpmkexsppiin`)
- **Incremental Pre-Migration User Backfill Repair Prepared**: `PASS` (`20261212000000_backfill_missing_auth_profiles.sql`)
- **TypeScript / ESLint / Production Build / Auth Unit Validation**: `PASS` (`unitSuite: PASS`, `tsc --noEmit` exit `0`, `npm run lint` exit `0`, `npm run build` exit `0`)
- **Local `supabase db lint --local`**: `BLOCKED` (Docker Engine stopped; `127.0.0.1:54322` connection refused)
- **Hosted Schema Application & Live Multi-Role Sign-In E2E Tests**: `PENDING` user approval/execution of `supabase db push` or Dashboard SQL migrations on `yuscgllxhpmkexsppiin`.
