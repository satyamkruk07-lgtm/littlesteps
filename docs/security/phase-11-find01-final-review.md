# Little Steps — FIND-01 Final Security Review
## Option A: Dedicated Safe Public Catalog Views

- **Reviewed Artifacts:**
  - `supabase/proposed/20261224014000_safe_public_catalog_views.sql` (original Option A migration)
  - `supabase/proposed/20261224014000_safe_public_catalog_views_verify.sql` (v1 verifier)
  - `supabase/proposed/20261224015000_safe_public_catalog_views_v2.sql` (revised Option A migration reasserting `provider_profiles` grants)
  - `supabase/proposed/20261224015000_safe_public_catalog_views_verify_v2.sql` (v2 verifier with exact column allowlist & role inheritance checks)
  - `docs/security/phase-11-find01-option-a-implementation-review.md`
- **Review Date:** 2026-12-24
- **Remote Database Status:** Unapplied (strictly read-only review; zero remote SQL executed)

---

## CHECK 1 — `public.provider_profiles` Privileges

- **Status:** **PASS** (currently on live DB via `20261210`) / **STATIC REVIEW PASS** (in `v2` migration)
- **Findings:**
  1. **Report-vs-Migration Consistency:** `20261224014000_safe_public_catalog_views.sql` explicitly issued `REVOKE ALL ... FROM PUBLIC, anon` only on the five catalog tables (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`), relying on `20261210000000_initial_schema.sql` lines 2182 & 2196 (`REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon, authenticated; GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_profiles TO authenticated;`) and `provider_profiles_select_policy` (`TO authenticated`, `USING ((SELECT auth.uid()) = user_id OR public.is_admin())`).
  2. **Live Probe Verification:** Earlier read-only anonymous REST probe `GET /rest/v1/provider_profiles?select=id&limit=5` returned `HTTP 401 {"code":"42501","message":"permission denied for table provider_profiles"}`.
  3. **Public Requirement Assessment:** Direct anonymous access to `provider_profiles` is **not** required or safe (`provider_profiles` holds `user_id`, `organization_name`, `bio`, `license_number`, `verification_status`, `verified_at`, `verified_by`, `rejection_reason`). The five public views use `provider_profiles.verification_status = 'approved'` internally via `JOIN` without projecting any column from `provider_profiles`.
  4. **Resolution Applied:** Updated `docs/security/phase-11-find01-option-a-implementation-review.md` to match `20261224014000` accurately, and created `supabase/proposed/20261224015000_safe_public_catalog_views_v2.sql` which explicitly reasserts `REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon;` and preserves `GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_profiles TO authenticated;`.

---

## CHECK 2 — View Owner Security

- **Status:** **STATIC REVIEW PASS** (migration design) / **NEEDS REVIEW** (live `pg_roles` / `pg_class` owner verification pending SQL Editor run)
- **Findings:**
  1. All five views use `WITH (security_barrier = true, security_invoker = false)`.
  2. Under Supabase migrations, views are owned by the migration execution role (normally `postgres`, which holds `BYPASSRLS`, owns the base tables, and has `SELECT` on all five catalog tables + `provider_profiles`).
  3. Because `security_invoker = false` executes as the view owner and `BYPASSRLS` skips base-table RLS, **every view embeds the full publication and provider-verification `JOIN`/`WHERE` predicates directly** (`dc.is_published = true AND pp.verification_status = 'approved'` plus entity `is_active` / `is_published`), so only explicitly approved public rows can ever be returned regardless of owner `BYPASSRLS`.
  4. `security_barrier = true` prevents PostgreSQL from evaluating caller-supplied leaky expressions ahead of the view's `WHERE` predicates.
  5. `20261224015000_safe_public_catalog_views_verify_v2.sql` (Queries 1 & 7) explicitly reports `view_owner`, `owner_is_superuser`, `owner_bypassrls`, `owner_select_on_base_table`, `owner_select_on_provider_profiles`, `table_owner`, `relrowsecurity`, `relforcerowsecurity`, `view_security_options`, and `view_definition`.

---

## CHECK 3 — Exact Public Column Allowlist

- **Status:** **STATIC REVIEW PASS** (exact column match in `20261224014000` & `20261224015000_v2`, verified structurally via Query 8 in `v2` verifier)
- **Exact Allowlist Verified Against Migration SQL:**
  - `public_daycare_centers`: `id, name, slug, description, city, state, country, is_24_7, min_age_months, max_age_months` (10 columns)
  - `public_caregivers`: `id, center_id, display_name, title, bio, years_experience, certifications, languages` (8 columns)
  - `public_pricing_plans`: `id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month` (8 columns)
  - `public_availability_slots`: `id, center_id, slot_type, starts_at, ends_at, has_availability` (6 columns)
  - `public_reviews`: `id, center_id, rating, comment, created_at` (5 columns)
- **Verifier Upgrade:** Query 8 in `20261224015000_safe_public_catalog_views_verify_v2.sql` replaces blacklist-only checking with exact ordered array equality (`actual_cols = expected_cols`) plus explicit `missing_columns` and `extra_columns` (`EXCEPT`) reporting.

---

## CHECK 4 — Permission & Policy Coverage (Cross-Schema & Role Inheritance)

- **Status:** **STATIC REVIEW PASS** (cross-schema static trace across all 7 migrations) / **BLOCKED** (live `pg_policies`/`pg_auth_members` execution pending DB apply/SQL Editor)
- **Helper Function Dependent Audit Across Entire Schema:**
  Searched all 7 migrations in `supabase/migrations/` for all references to the 7 helper functions:
  - `is_admin()` → Used only in `TO authenticated` policies (`profiles`, `children`, `provider_profiles`, `daycare_centers`, `caregivers`, `provider_documents`, `pricing_plans`, `availability_slots`, `subscriptions`, `bookings`, `reviews`, `notifications`, `booking_moderation_notes`, `payments`, `storage.objects`) and `SECURITY DEFINER`/admin triggers.
  - `owns_provider_profile(uuid)` → Used only in `TO authenticated` policies on `daycare_centers` and `provider_documents`.
  - `owns_center(uuid)` → Used only in `TO authenticated` policies (`caregivers`, `pricing_plans`, `availability_slots`, `subscriptions`, `bookings`, `reviews`) and authenticated RPCs (`get_provider_payment_summaries`, `transition_booking_status`, `get_booking_parent_contact`, `transition_subscription_status`).
  - `has_provider_profile()` → Used only in `TO authenticated` `storage.objects` policies and `can_modify_provider_storage_object(text)`.
  - `provider_has_active_child_booking(uuid)` → Used only in `TO authenticated` `children_select_policy`.
  - `is_provider_verified(uuid)` & `is_center_publicly_visible(uuid)` → Used in `guard_daycare_center_publish()` trigger (`SECURITY DEFINER`) and the `SELECT` / `INSERT` / `UPDATE` policies on `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews` — all of which are strictly `TO authenticated` after Option A.
- **Compatibility Finding:** **Zero** non-catalog authenticated workflows or triggers break when `anon` and `PUBLIC` `EXECUTE` are revoked from all 7 helpers.
- **Verifier Upgrade:** `20261224015000_safe_public_catalog_views_verify_v2.sql` (Queries 2–6) now audits `anon` `SELECT`/`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`, `PUBLIC` table & column grants, `pg_roles` + `pg_auth_members` role inheritance (`anon`, `authenticated`, `authenticator`), `provider_profiles` policies, and ALL `public`/`storage` policies referencing any of the 7 helper functions.

---

## CHECK 5 — Public Free-Text Privacy (`description`, `bio`, `comment`)

- **Status:** **FAIL (Insufficient Free-Text PII & Pre-Publication Safeguards)**
- **Findings from Code & Schema Inspection:**
  1. **`daycare_centers.description` (`lib/provider/validation.ts:116`, `features/provider/actions.ts:773-825`):**
     - Validated only for max length (`2000` chars). No server-side detection or redaction of phone numbers, emails, street addresses, or children's/parents' personal details.
     - While first publication requires `provider_profiles.verification_status = 'approved'` (`guard_daycare_center_publish`), once approved, a provider can edit `description` on a published center and keep `is_published = true` without triggering Admin re-review or email notification (`coreFieldsChanged` excludes `description`).
  2. **`caregivers.bio` (`lib/provider/validation.ts:227`, `features/provider/actions.ts:900-1055`):**
     - Validated only for max length (`800` chars). No PII scanner.
     - **No pre-publication or background-check gate:** Once a provider's center is published, newly added or edited active caregivers (`is_active = true`) appear publicly in `public_caregivers` immediately, even while `is_background_checked = false` (`caregivers_authenticated_select_policy` and `public_caregivers` filter only on `cg.is_active = true`).
  3. **`reviews.comment` (`lib/parent/validation.ts:345`, `20261210000000_initial_schema.sql:325`, `guard_review_changes`):**
     - Validated only for max length (`1500` chars) and restricted to Parents with a `completed` booking at the center (`guard_review_changes`).
     - **`is_published` defaults to `true` (`NEW.is_published := true`),** meaning any parent comment (which could inadvertently contain a child's full name, medical/allergy note, parent phone number, or pickup address) becomes immediately visible in `public_reviews` without pre-moderation or automated PII filtering. Admin moderation (`adminToggleReviewPublishedAction` / `adminDeleteReviewAction`) is strictly post-hoc.
- **Required Application-Level Safeguards:**
  1. Add a shared server-side PII pattern guard on `daycare_centers.description`, `caregivers.bio`, and `reviews.comment` (rejecting or warning/blocking phone patterns, email addresses, URLs/social handles, and common street-address / numeric ID patterns) alongside clear UI privacy notices ("Do not include child full names, medical details, phone numbers, or addresses").
  2. Gate `public_reviews` (or set `reviews.is_published = false` on insert/update until Admin moderation, or add a reporting/pre-approval workflow) if anonymous unauthenticated visitors will browse raw review text before Admin moderation.
  3. Consider requiring `cg.is_background_checked = true` (or Admin review) before exposing `caregivers.bio` to `anon` in `public_caregivers` / `daycare_centers.description` edits triggering review flag when modified.

---

## Summary Matrix

| Check | Result | Notes |
|---|---|---|
| Check 1 — `provider_profiles` Privileges | **PASS** (Live) / **STATIC REVIEW PASS** (v2 SQL) | Report corrected; `20261224015000_safe_public_catalog_views_v2.sql` explicitly reasserts `REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon`. |
| Check 2 — View Owner Security | **STATIC REVIEW PASS** / **NEEDS REVIEW** | Safe owner-context `JOIN` + `security_barrier = true`; live `pg_roles`/`pg_class` inspection in `v2` verifier pending SQL Editor run. |
| Check 3 — Exact Public Column Allowlist | **STATIC REVIEW PASS** | Exact allowlist enforced in SQL views and asserted in `v2` verifier Query 8 (`missing_columns` & `extra_columns`). |
| Check 4 — Permission & Policy Coverage | **STATIC REVIEW PASS** / **BLOCKED** | Cross-schema check confirms zero broken authenticated dependencies; live `v2` catalog verification pending. |
| Check 5 — Public Free-Text Privacy | **FAIL** | Length-only validation (`description`, `bio`, `comment`), auto-published `reviews` (`is_published = true`) and `caregivers.bio` without pre-moderation or server-side PII pattern filtering. |

---

## Final Recommendation

**NEEDS FURTHER REMEDIATION**

While the database Option A remediation in [20261224015000_safe_public_catalog_views_v2.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224015000_safe_public_catalog_views_v2.sql) and its companion read-only verifier [20261224015000_safe_public_catalog_views_verify_v2.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224015000_safe_public_catalog_views_verify_v2.sql) resolve Checks 1–4 cleanly (and are ready for read-only pre-deployment verification in Supabase SQL Editor), **Check 5 confirmed that application-level free-text PII safeguards and pre-publication controls on `daycare_centers.description`, `caregivers.bio`, and `reviews.comment` are currently insufficient for unauthenticated public exposure**.
