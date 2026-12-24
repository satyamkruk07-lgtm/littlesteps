# Pre-Deployment Security Review
## Phase 11 — FIND-01 Public Catalog Discovery RLS Fix

- **Reviewed Migration:** `supabase/proposed/20261224000000_public_discovery_rls_fix.sql`
- **Reviewed Verification Script:** `supabase/proposed/20261224000000_public_discovery_rls_verify.sql`
- **Review Date:** 2026-12-24
- **Mode:** Strictly Read-Only Pre-Deployment Review (no migrations applied, no remote SQL mutations, no files modified other than this report)

---

## 1. Executive Summary

The proposed migration `20261224000000_public_discovery_rls_fix.sql` correctly resolves the `SQLSTATE 42501` (`permission denied for function owns_provider_profile` / `owns_center`) defect by splitting the five combined `TO anon, authenticated` `SELECT` policies into separate `TO anon` and `TO authenticated` policies while keeping `EXECUTE` on `owns_provider_profile()`, `owns_center()`, and `is_admin()` revoked from `anon`.

**HOWEVER — DO NOT APPROVE FOR PRODUCTION AS WRITTEN.**  
Once the `TO anon` `SELECT` policies allow anonymous row access, existing table-level `GRANT SELECT ON public.<table_name> TO anon` statements in `20261210000000_initial_schema.sql` will immediately expose **all columns** of publicly visible rows to unauthenticated callers via PostgREST — including **`reviews.parent_id`** (persistent `auth.users.id` UUIDs), **`reviews.booking_id`**, **`daycare_centers.contact_phone` / `contact_email` / exact street & GPS fields / `provider_id`**, **`availability_slots.booked_count`**, and **`caregivers.is_background_checked`**. In addition, `20261224000000_public_discovery_rls_verify.sql` lacks RLS-enablement, column-privilege, `prosecdef`/`search_path`, and `PUBLIC`-grant checks.

| Review Area | Status | Notes |
|---|---|---|
| Check 1 — Public Column Exposure | **FAIL** | Table-level `GRANT SELECT ... TO anon` exposes `reviews.parent_id`, `reviews.booking_id`, center direct contact/street/GPS/`provider_id`, and `availability_slots.booked_count`. |
| Check 2 — Helper Function Security | **NEEDS REVIEW** | Code review of migrations shows `SECURITY DEFINER`, `SET search_path = ''`, and correct revocations; live `/rpc/is_provider_verified` returns `200 false` to `anon` (boolean UUID oracle for approved providers without published centers). Direct `pg_proc.proowner`/`prosrc` verification requires SQL Editor / `psql`. |
| Check 3 — Complete RLS Policy Inventory | **NEEDS REVIEW** | Migration history shows only the 5 `SELECT` policies apply `TO anon` and zero `TO PUBLIC` policies; live `pg_policies` catalog could not be queried from workspace (no Postgres connection string). |
| Check 4 — Role & Function Permissions | **PASS** (Local + Live `anon` RPC probes) | `anon` execution is denied on `owns_provider_profile`, `owns_center`, `is_admin`, `has_provider_profile`, and `provider_has_active_child_booking`, and granted only for `is_provider_verified` and `is_center_publicly_visible`. |
| Check 5 — Proposed Migration SQL & Safety | **FAIL** | SQL syntax, signatures, policy names, and `authenticated` parity pass, but missing column/view restriction causes PII/operational data exposure once applied. |
| Check 6 — Verification Script Completeness | **FAIL** | Missing `relrowsecurity`, column-level `anon`/`PUBLIC` privileges, `prosecdef`/`proconfig`/`proowner`, `PUBLIC` execute checks, and overly-permissive policy assertions. |
| Check 7 — Alignment with Public Access Expectations | **FAIL** | Anonymous user would receive private identifiers (`parent_id`, `booking_id`) and operational/contact fields (`contact_phone`, `contact_email`, `booked_count`) if deployed as-is. |
| **Overall Deployment Decision** | **FAIL — HOLD / REVISE BEFORE APPROVAL** | Revise migration to restrict anonymous column/view access and expand verification SQL first. |

---

## 2. Public Column Exposure Findings (Check 1)

In `20261210000000_initial_schema.sql` (lines 2202–2215), all five tables have **table-level** `GRANT SELECT ON public.<table> TO anon, authenticated;` with zero column-level restrictions.

| Table | Safe Public Catalog Columns | Sensitive / Unintended Columns Currently Granted to `anon` | Impact If Deployed As-Is |
|---|---|---|---|
| `public.reviews` | `id`, `center_id`, `rating`, `comment`, `created_at` | **`parent_id`** (`profiles.id` = `auth.users.id`), **`booking_id`**, `is_published`, `updated_at` | **HIGH:** Any anonymous caller querying `/rest/v1/reviews?select=id,parent_id,booking_id,center_id,created_at` can harvest persistent parent user UUIDs and booking UUIDs, correlating individual families across centers and attendance dates (even though `lib/parent/queries.ts` omits `parent_id` in UI queries). |
| `public.daycare_centers` | `id`, `name`, `slug`, `description`, `city`, `state`, `country`, `is_24_7`, `min_age_months`, `max_age_months` | **`contact_phone`**, **`contact_email`**, **`address_line1`**, **`address_line2`**, **`postal_code`**, **`latitude`**, **`longitude`**, **`provider_id`**, `total_capacity`, `is_published`, `created_at`, `updated_at` | **MEDIUM:** Exposes direct center phone numbers, emails, exact street/GPS locations, capacities, and internal `provider_id` FK to unauthenticated scraping even when public discovery UI does not require them. |
| `public.availability_slots` | `id`, `center_id`, `slot_type`, `starts_at`, `ends_at` (or omit entirely for `anon`) | **`booked_count`**, `capacity`, `is_active`, `created_at`, `updated_at` | **MEDIUM:** Exposes live child headcounts (`booked_count`) per time window at physical childcare locations to anonymous scrapers; no unauthenticated Next.js page queries `availability_slots`. |
| `public.caregivers` | `id`, `center_id`, `display_name`, `title`, `bio`, `years_experience`, `certifications`, `languages` | `is_background_checked`, `is_active`, `created_at`, `updated_at` | **LOW:** Schema already excludes caregiver phone numbers, emails, home addresses, and document references; however `is_background_checked` and internal flags/timestamps remain exposed. |
| `public.pricing_plans` | `id`, `center_id`, `name`, `billing_unit`, `price_cents`, `currency`, `age_group`, `included_hours_per_month` | `is_active`, `created_at`, `updated_at` | **LOW:** Exposes internal audit timestamps and active toggle flag only; no PII or secret billing credentials. |

### Recommended Safest Design
1. **Recommended Option A (Dedicated Public Read-Only Views + `REVOKE SELECT ON Base Tables FROM anon`):**
   - Revoke `SELECT` from `anon` on all five base tables (`REVOKE SELECT ON public.daycare_centers, public.caregivers, public.pricing_plans, public.availability_slots, public.reviews FROM anon;`).
   - Create dedicated public catalog views (e.g. `public.public_daycare_centers`, `public.public_caregivers`, `public.public_pricing_plans`, `public.public_reviews`, plus optionally `public.public_availability_slots` exposing boolean `has_open_spots` instead of raw `booked_count`/`capacity`) containing **only** safe public columns and filtering to published/verified rows.
   - Advantage: `anon` can run `?select=*` safely in PostgREST without hitting column-privilege 401s, `reviews.parent_id`/`booking_id` and `availability_slots.booked_count` are structurally unreachable by `anon`, and **you can also revoke `anon` `EXECUTE` on `is_provider_verified()` / `is_center_publicly_visible()`** if views run as owner (`security_invoker = false`, with explicit column/WHERE filtering).
   - Authenticated Parent, Provider, and Admin queries (`authenticated`) continue working seamlessly with zero breaking changes.
2. **Alternative Option B (Column-Level `GRANT SELECT (col1, ...)` to `anon`):**
   - `REVOKE SELECT ON ... FROM anon; GRANT SELECT (<safe_columns>) ON public.<table> TO anon;` while keeping `GRANT SELECT ON ... TO authenticated;`.
   - Note: With column-level `GRANT`, `anon` PostgREST queries MUST explicitly list permitted columns (`select=id,name,...`), because `select=*` fails when any column lacks `SELECT` privilege; additionally, `anon` retains `EXECUTE` on `is_provider_verified()` and `is_center_publicly_visible()`.

*(Note: Verify in `app/` / `features/` / `lib/`: codebase search confirmed **0** unauthenticated Next.js pages or client components currently query these 5 tables — every `.from(...)` query runs inside `requireRole`/`assertActionRole`-protected Parent, Provider, or Admin code. Thus Option A introduces zero frontend regressions.)*

---

## 3. Helper Function Security Findings (Check 2)

Reviewed definitions in `supabase/migrations/20261210000000_initial_schema.sql` (lines 436–545 and 2117–2137) and tested live anonymous PostgREST `/rpc/*` calls:

| Function | `SECURITY` & `search_path` | Target Grants (`anon` / `authenticated` / `PUBLIC`) | Underlying Tables Read | Findings & Information Leakage Risk |
|---|---|---|---|---|
| `public.is_provider_verified(p_provider_id uuid)` | `SECURITY DEFINER`, `STABLE`, `SET search_path = ''` | `anon`: **YES** / `authenticated`: **YES** / `PUBLIC`: **NO** | `public.provider_profiles` (`verification_status = 'approved'`) | **NEEDS REVIEW (Low Oracle):** Live probe returned `200 false` for dummy UUID. Returns `boolean` only — exposes zero `provider_profiles` columns (`license_number`, `user_id`, `organization_name`, `rejection_reason`). However, an anonymous caller knowing a `provider_id` UUID can probe whether that provider is `approved` even if all their centers are unpublished. |
| `public.is_center_publicly_visible(p_center_id uuid)` | `SECURITY DEFINER`, `STABLE`, `SET search_path = ''` | `anon`: **YES** / `authenticated`: **YES** / `PUBLIC`: **NO** | `public.daycare_centers` JOIN `public.provider_profiles` | **PASS:** Live probe returned `200 false`. Returns `true` only when `dc.is_published = true AND pp.verification_status = 'approved'` — leaks no unpublished/unverified state. |
| `public.owns_provider_profile(p_provider_id uuid)` | `SECURITY DEFINER`, `STABLE`, `SET search_path = ''` | `anon`: **NO** (`401/42501`) / `authenticated`: **YES** / `PUBLIC`: **NO** | `public.provider_profiles` (`pp.user_id = auth.uid()`) | **PASS:** Scoped strictly to caller `auth.uid()`; anonymous RPC execution verified denied (`401/42501`). |
| `public.owns_center(p_center_id uuid)` | `SECURITY DEFINER`, `STABLE`, `SET search_path = ''` | `anon`: **NO** (`401/42501`) / `authenticated`: **YES** / `PUBLIC`: **NO** | `public.daycare_centers` JOIN `public.provider_profiles` (`pp.user_id = auth.uid()`) | **PASS:** Scoped strictly to caller `auth.uid()`; anonymous RPC execution verified denied (`401/42501`). |
| `public.is_admin()` | `SECURITY DEFINER`, `STABLE`, `SET search_path = ''` | `anon`: **NO** (`401/42501`) / `authenticated`: **YES** / `PUBLIC`: **NO** | `public.admin_users` (`user_id = auth.uid() AND is_active = true`) | **PASS:** Uses `admin_users.is_active = true`, never `profiles.role`; anonymous RPC execution verified denied (`401/42501`). |

> **Catalog Verification Note:** Deployed `pg_proc.prosrc`, `pg_get_userbyid(proowner)`, and `proconfig` on the remote database could not be directly queried from the workspace because `.env.local` intentionally omits database superuser/service-role credentials. These attributes must be confirmed in Supabase SQL Editor using the expanded verification script in Section 7.

---

## 4. Complete RLS Policy Inventory (Check 3)

Based on complete inspection of all 7 migrations (`20261210000000` through `20261223225000`):

| Table | RLS Enabled (`initial_schema`) | Current Deployed Policies | Post-Migration Policies (Proposed) | `TO PUBLIC` or Extra Permissive Policies? |
|---|---|---|---|---|
| `daycare_centers` | Yes | `daycare_centers_select_policy` (`TO anon, authenticated`), `insert`/`update`/`delete` (`TO authenticated`; `insert` hardened in `20261212112000` with `NOT public.is_admin()`) | Replaces `_select_policy` with `daycare_centers_anon_select_policy` (`TO anon`) + `daycare_centers_authenticated_select_policy` (`TO authenticated`) | None in migrations (**NEEDS REVIEW** in live `pg_policies`) |
| `caregivers` | Yes | `caregivers_select_policy` (`TO anon, authenticated`), `insert`/`update`/`delete` (`TO authenticated`) | Replaces `_select_policy` with `caregivers_anon_select_policy` (`TO anon`) + `caregivers_authenticated_select_policy` (`TO authenticated`) | None in migrations (**NEEDS REVIEW** in live `pg_policies`) |
| `pricing_plans` | Yes | `pricing_plans_select_policy` (`TO anon, authenticated`), `insert`/`update`/`delete` (`TO authenticated`) | Replaces `_select_policy` with `pricing_plans_anon_select_policy` (`TO anon`) + `pricing_plans_authenticated_select_policy` (`TO authenticated`) | None in migrations (**NEEDS REVIEW** in live `pg_policies`) |
| `availability_slots` | Yes | `availability_slots_select_policy` (`TO anon, authenticated`), `insert`/`update`/`delete` (`TO authenticated`) | Replaces `_select_policy` with `availability_slots_anon_select_policy` (`TO anon`) + `availability_slots_authenticated_select_policy` (`TO authenticated`) | None in migrations (**NEEDS REVIEW** in live `pg_policies`) |
| `reviews` | Yes | `reviews_select_policy` (`TO anon, authenticated`), `insert` (hardened in `20261212112000` with `NOT public.is_admin()`), `update`/`delete` (`TO authenticated`) | Replaces `_select_policy` with `reviews_anon_select_policy` (`TO anon`) + `reviews_authenticated_select_policy` (`TO authenticated`) | None in migrations (**NEEDS REVIEW** in live `pg_policies`) |

- Note on `reviews_authenticated_select_policy`: preserves existing behavior where any signed-in `authenticated` user reading published reviews can also select `reviews.parent_id` and `reviews.booking_id` due to table-level `GRANT SELECT ON public.reviews TO authenticated` (only `anon` vs `authenticated` split is in scope of this migration, though tightening `reviews` public queries via a view benefits both `anon` and unrelated `authenticated` readers).

---

## 5. Function & Role Permission Verification (Check 4)

Reviewed Section 6 of `20261224000000_public_discovery_rls_fix.sql` and cross-checked all policy/trigger dependents:
- `is_admin()`, `owns_provider_profile(uuid)`, `owns_center(uuid)`, `has_provider_profile()`, `provider_has_active_child_booking(uuid)`:
  - `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` → **PASS** (prevents `PUBLIC` inheritance and denies `anon` direct/indirect execution).
  - `GRANT EXECUTE ON FUNCTION ... TO authenticated;` → **PASS** (required by authenticated RLS policies and RPCs such as `get_provider_payment_summaries()` and `transition_booking_status()`).
- `is_provider_verified(uuid)` & `is_center_publicly_visible(uuid)`:
  - `REVOKE ALL ON FUNCTION ... FROM PUBLIC; GRANT EXECUTE ... TO anon, authenticated;` → **PASS** for proposed `anon` policy design (though unnecessary if Option A public views are adopted instead of direct base-table `SELECT` for `anon`).

---

## 6. Proposed Migration Review (Check 5)

Evaluated `supabase/proposed/20261224000000_public_discovery_rls_fix.sql`:
- **SQL Correctness & Transaction Safety:** **PASS** — Wrapped in `BEGIN; ... COMMIT;`, uses `DROP POLICY IF EXISTS` idempotently, exact parameter types `(uuid)`, and ends with `NOTIFY pgrst, 'reload schema';`.
- **Policy Composition & Authenticated Parity:** **PASS** — Authenticated `USING` expressions match `20261210000000_initial_schema.sql` verbatim; Provider ownership, Parent review self-view, and Admin oversight remain intact.
- **Unresolved Security Defect in Migration Scope:** **FAIL** — Leaves full table-level `GRANT SELECT ON public.<5 tables> TO anon` intact, which would immediately expose `reviews.parent_id`, `reviews.booking_id`, `daycare_centers` direct contact/address/GPS/`provider_id`, `availability_slots.booked_count`, and `caregivers.is_background_checked` to anonymous callers as soon as the policy error is fixed.

---

## 7. Verification Script Gaps (Check 6)

`supabase/proposed/20261224000000_public_discovery_rls_verify.sql` currently only checks `pg_policies WHERE cmd = 'SELECT'` and `has_function_privilege` for `anon`/`authenticated`. Before pre/post deployment use, expand it (read-only `SELECT`s only) to verify:

1. **RLS Enabled Check:** Query `pg_class` + `pg_namespace` for `relrowsecurity` and `relforcerowsecurity` on `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`, and `provider_profiles`.
2. **Complete Policy Inventory & Unsafe-Policy Detector:** Remove `AND cmd = 'SELECT'` (inspect all commands including `ALL`, `INSERT`, `UPDATE`, `DELETE`) and add a boolean assertion column checking that NO policy with `'anon' = ANY(roles)` or `'public' = ANY(roles)` references `owns_provider_profile`, `owns_center`, `is_admin`, `has_provider_profile`, `provider_has_active_child_booking`, or `auth.uid()`.
3. **Anonymous & `PUBLIC` Column-Level Privileges:** Query `information_schema.column_privileges` (or `pg_attribute` + `has_column_privilege('anon', ...)` / `has_column_privilege('public', ...)`) across the 5 tables to explicitly flag sensitive columns (`reviews.parent_id`, `reviews.booking_id`, `daycare_centers.contact_phone`, `contact_email`, `address_line1`, `address_line2`, `postal_code`, `latitude`, `longitude`, `provider_id`, `availability_slots.booked_count`).
4. **Public View Inventory (if Option A is adopted):** Verify view existence, `pg_views.definition`, and `has_table_privilege('anon', ...)` on views vs base tables.
5. **Function Security Attributes & `PUBLIC` Grants:** Include `p.prosecdef`, `p.proconfig`, `pg_get_userbyid(p.proowner) AS function_owner`, and `has_function_privilege('public', p.oid, 'EXECUTE') AS public_can_execute` (and `pg_get_functiondef(p.oid)` / `prosrc` inspection without sensitive literals).
6. **Table-Level `PUBLIC` & `anon` DML Privilege Audit:** Verify `has_table_privilege('public', ...)` and `has_table_privilege('anon', ..., 'INSERT/UPDATE/DELETE')` are all `false`.

---

## 8. Confirmed Risks

| Risk ID | Severity | Description | Status |
|---|---|---|---|
| **REV-01** | **High** | Applying `20261224000000_public_discovery_rls_fix.sql` without narrowing `anon` column/view permissions exposes **`reviews.parent_id`** (`auth.users.id`) and **`reviews.booking_id`** to unauthenticated PostgREST callers. | **FAIL** (Confirmed in `20261210` grants + `20261224` fix) |
| **REV-02** | **Medium** | Table-level `GRANT SELECT TO anon` also exposes **`daycare_centers`** direct `contact_phone`, `contact_email`, street address, GPS coordinates, `provider_id`, and **`availability_slots.booked_count`/`capacity`** to anonymous scrapers. | **FAIL** |
| **REV-03** | **Low** | Direct `anon` `EXECUTE` on `is_provider_verified(uuid)` exposes a boolean approval oracle for known `provider_id` UUIDs even when centers are unpublished. | **NEEDS REVIEW** |
| **REV-04** | **Medium** | Verification script `20261224000000_public_discovery_rls_verify.sql` cannot detect `TO PUBLIC` policies, missing RLS, `SECURITY DEFINER`/`search_path` drift, `PUBLIC` function privileges, or unintended column-level `anon` grants. | **FAIL** |

---

## 9. Required Corrections Before Approval

1. **Eliminate Unintended Anonymous Column Exposure in `20261224000000_public_discovery_rls_fix.sql`:**
   - **Preferred:** Revoke `SELECT` from `anon` on all 5 raw base tables (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`) and create security-scoped public views exposing **only** safe public columns (omitting `reviews.parent_id`, `reviews.booking_id`, `daycare_centers.provider_id`/`contact_phone`/`contact_email`/`address_line1`/`address_line2`/`postal_code`/`latitude`/`longitude`/`total_capacity`, `availability_slots.booked_count`, and `caregivers.is_background_checked`); optionally revoke `anon` `EXECUTE` on `is_provider_verified(uuid)` if `anon` queries views instead of base tables.
   - **If direct `anon` `SELECT` on `daycare_centers` etc. is explicitly required:** Replace table-level `GRANT SELECT ... TO anon` with `REVOKE SELECT ON public.<table_name> FROM anon;` followed by explicit `GRANT SELECT (<approved_public_columns_only>) ON public.<table_name> TO anon;`, strictly excluding `reviews.parent_id`, `reviews.booking_id`, `availability_slots.booked_count`, and private/direct center contact fields, while retaining full `GRANT SELECT ... TO authenticated`.
2. **Harden `20261224000000_public_discovery_rls_verify.sql`:**
   - Add read-only catalog checks for `pg_class.relrowsecurity`, full `pg_policies` (`cmd` + `qual` + `with_check` + unsafe predicate flags), `anon`/`PUBLIC` column-level privileges, and `pg_proc.prosecdef` / `proconfig` / `proowner` / `PUBLIC` `EXECUTE` status.
3. **Run Read-Only Live Catalog Inspection:**
   - Execute the expanded `20261224000000_public_discovery_rls_verify.sql` in Supabase SQL Editor (read-only) before and after approval to confirm zero unexpected `TO PUBLIC` policies or live drift from migrations.

---

## 10. Final Recommendation

- **Recommendation:** **DO NOT APPROVE FOR PRODUCTION DEPLOYMENT YET (`FAIL` / Hold).**
- **Next Step:** Await user confirmation on whether anonymous discovery should use **Option A (Dedicated Safe Public Views)** or **Option B (Restricted Column-Level `GRANT SELECT (...) TO anon`)**, then update `supabase/proposed/20261224000000_public_discovery_rls_fix.sql` and `supabase/proposed/20261224000000_public_discovery_rls_verify.sql` for final sign-off before any remote deployment.
