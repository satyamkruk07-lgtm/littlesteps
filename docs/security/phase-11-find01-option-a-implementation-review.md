# Phase 11 — FIND-01 Remediation (Option A)
## Dedicated Safe Public Catalog Views — Implementation & Security Review

- **Project:** Little Steps — Trusted 24×7 Childcare Platform
- **Proposed Migration:** `supabase/proposed/20261224014000_safe_public_catalog_views.sql` (unapplied)
- **Read-Only Verifier:** `supabase/proposed/20261224014000_safe_public_catalog_views_verify.sql`
- **Superseded History Files (Preserved Untouched):**
  - `supabase/proposed/20261224000000_public_discovery_rls_fix.sql`
  - `supabase/proposed/20261224000000_public_discovery_rls_verify.sql`
- **Review Date:** 2026-12-24
- **Remote Database Status:** **NOT APPLIED** (awaiting independent review and explicit approval)

---

## 1. Public Frontend Query Inventory

Searched all `.ts` and `.tsx` files across `app/`, `components/`, `features/`, and `lib/` for `.from(...)` access to `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, and `reviews`:

| Route / Caller Surface | File(s) | Auth Requirement | Base Table(s) Queried | Public View Migration Needed? |
|---|---|---|---|---|
| Public Homepage (`/`), `/login`, `/signup`, `/forgot-password`, `/unauthorized` | `app/page.tsx`, `components/sections/DaycarePreviewSection.tsx`, `lib/data/homepage.ts` | Anonymous / Public | **None** (`DaycarePreviewSection` renders static `DAYCARE_PLACEHOLDER_PREVIEWS`) | **No** (zero anonymous Supabase queries in frontend code today) |
| Parent Dashboard & Discovery (`/parent/daycare`, `/parent/daycare/[id]`, `/parent/caregivers`, `/parent/subscriptions`, `/parent/reviews`) | `lib/parent/queries.ts`, `features/parent/actions.ts` | `requireRole(["parent"])` / `assertActionRole(["parent"])` | `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews` | **No** (authenticated Parent keeps authorized base-table access) |
| Provider Console (`/provider/*`) | `features/provider/queries.ts`, `features/provider/actions.ts` | `requireRole(["provider"])` / `assertActionRole(["provider"])` | `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews` | **No** (authenticated Provider keeps center-scoped base-table access) |
| Admin Console (`/admin/*`) | `features/admin/queries.ts`, `features/admin/actions.ts` | `requireRole(["admin"])` / `assertActionRole(["admin"])` | `daycare_centers`, `caregivers`, `pricing_plans`, `reviews` | **No** (authenticated Admin keeps oversight base-table access) |

**Conclusion:** Because zero current Next.js routes query those five tables anonymously, introducing the five `public_*` views requires **no frontend code changes** (`STATIC REVIEW PASS`), while immediately fixing anonymous Supabase PostgREST catalog discovery safely for public API consumers and future SSR public discovery pages.

---

## 2. Approved Public Column Mapping

Every view uses an explicit column list (no `SELECT *`) and excludes unnecessary internal identifiers, personal identifiers, direct facility contact/GPS fields, and live attendance headcounts:

| Base Table | Safe Public View | Approved Public Columns | Excluded Private / Internal Columns |
|---|---|---|---|
| `public.daycare_centers` | `public.public_daycare_centers` | `id`, `name`, `slug`, `description`, `city`, `state`, `country`, `is_24_7`, `min_age_months`, `max_age_months` | `provider_id`, `contact_phone`, `contact_email`, `address_line1`, `address_line2`, `postal_code`, `latitude`, `longitude`, `total_capacity`, `is_published`, `created_at`, `updated_at` |
| `public.caregivers` | `public.public_caregivers` | `id`, `center_id`, `display_name`, `title`, `bio`, `years_experience`, `certifications`, `languages` | `is_background_checked`, `is_active`, `created_at`, `updated_at` |
| `public.pricing_plans` | `public.public_pricing_plans` | `id`, `center_id`, `name`, `billing_unit`, `price_cents`, `currency`, `age_group`, `included_hours_per_month` | `is_active`, `created_at`, `updated_at` |
| `public.availability_slots` | `public.public_availability_slots` | `id`, `center_id`, `slot_type`, `starts_at`, `ends_at`, `(booked_count < capacity) AS has_availability` | `capacity`, `booked_count`, `is_active`, `created_at`, `updated_at` |
| `public.reviews` | `public.public_reviews` | `id`, `center_id`, `rating`, `comment`, `created_at` | `parent_id` (`auth.users.id`), `booking_id`, `is_published`, `updated_at` |

### Identifier Assessment (`provider_id` vs `center_id`)
- **`provider_id` excluded from `public_daycare_centers`:** None of the public child views join on `provider_id`; excluding it prevents anonymous correlation between published centers and internal `provider_profiles` UUIDs.
- **`center_id` retained on child views (`public_caregivers`, `public_pricing_plans`, `public_availability_slots`, `public_reviews`):** Required foreign key to associate public staff, pricing, slot windows, and reviews with `public_daycare_centers.id` (which is already a public catalog identifier).

---

## 3. New View Architecture & Row Visibility Rules

Each view in `supabase/proposed/20261224014000_safe_public_catalog_views.sql` filters rows directly via SQL `JOIN` + `WHERE` clauses matching the existing visibility business rules:

- `public.public_daycare_centers`: `JOIN public.provider_profiles pp ON pp.id = dc.provider_id WHERE dc.is_published = true AND pp.verification_status = 'approved'`
- `public.public_caregivers`: `JOIN public.daycare_centers dc ... JOIN public.provider_profiles pp ... WHERE cg.is_active = true AND dc.is_published = true AND pp.verification_status = 'approved'`
- `public.public_pricing_plans`: `JOIN public.daycare_centers dc ... JOIN public.provider_profiles pp ... WHERE pl.is_active = true AND dc.is_published = true AND pp.verification_status = 'approved'`
- `public.public_availability_slots`: `JOIN public.daycare_centers dc ... JOIN public.provider_profiles pp ... WHERE s.is_active = true AND dc.is_published = true AND pp.verification_status = 'approved'`
- `public.public_reviews`: `JOIN public.daycare_centers dc ... JOIN public.provider_profiles pp ... WHERE r.is_published = true AND dc.is_published = true AND pp.verification_status = 'approved'`

---

## 4. View Owner & Security Model

- **Options:** All five views are created with `WITH (security_barrier = true, security_invoker = false)`.
- **Why `security_invoker = false` (Owner Execution):** Because `anon` is revoked from all underlying base tables (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`) and from `provider_profiles`, `security_invoker = true` would fail anonymous queries with `permission denied for table ...`. Running with owner permissions (`security_invoker = false`) allows `anon` to read only the curated projection without receiving any base-table `SELECT` privilege.
- **Accounting for Privileged Owner `BYPASSRLS`:** In Supabase, the migration role (`postgres`) typically holds `BYPASSRLS`. Rather than relying on base-table RLS or `is_center_publicly_visible()`, every view hardcodes the full `dc.is_published = true AND pp.verification_status = 'approved'` (plus entity active/published flags) directly inside the view query.
- **Why `security_barrier = true`:** Prevents PostgreSQL query planner pushdown of user-supplied predicates/functions ahead of the view's publication/verification filters (preventing error-based/timing side-channel inference against unpublished rows).
- **View Grants:** `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT SELECT ON public.public_* TO anon, authenticated;` — strictly read-only (`INSERT`, `UPDATE`, `DELETE` denied).

---

## 5. Base-Table Permission Changes

For `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, and `reviews`:
1. **Privilege Revocation:** `REVOKE ALL ON public.<table> FROM PUBLIC, anon;` in `20261224014000_safe_public_catalog_views.sql` removes both table-level `SELECT` and any inherited or column-level privileges for `PUBLIC` and `anon`. *(Note: `20261224014000` explicitly revokes only these five catalog tables; `public.provider_profiles` relies on `REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon` from `20261210000000_initial_schema.sql`, which is explicitly reasserted in revised migration `20261224015000_safe_public_catalog_views_v2.sql`.)*
2. **Authenticated Grants Preserved:** `GRANT SELECT, INSERT, UPDATE, DELETE ON public.<table> TO authenticated;` preserves the exact authenticated permissions from `20261210000000_initial_schema.sql` (and `service_role` permissions remain untouched).
3. **RLS Policy Scopes Tightened:** Drops legacy combined `TO anon, authenticated` `*_select_policy` rules (and any `*_anon_select_policy` / `*_authenticated_select_policy` variants idempotently) and recreates **only `*_authenticated_select_policy TO authenticated`** with the exact existing Parent/Provider/Admin `USING` predicates. Anonymous access to base tables now fails closed at both the privilege layer and the RLS layer.

---

## 6. Restricted Function Permissions

Section 5 of `20261224014000_safe_public_catalog_views.sql` revokes `PUBLIC` and `anon` `EXECUTE` from **all seven** helper functions, granting `EXECUTE` strictly `TO authenticated`:
- `public.is_admin()` → `PUBLIC: NO`, `anon: NO`, `authenticated: YES`
- `public.owns_provider_profile(uuid)` → `PUBLIC: NO`, `anon: NO`, `authenticated: YES`
- `public.owns_center(uuid)` → `PUBLIC: NO`, `anon: NO`, `authenticated: YES`
- `public.has_provider_profile()` → `PUBLIC: NO`, `anon: NO`, `authenticated: YES`
- `public.provider_has_active_child_booking(uuid)` → `PUBLIC: NO`, `anon: NO`, `authenticated: YES`
- `public.is_provider_verified(uuid)` → `PUBLIC: NO`, `anon: **NO**`, `authenticated: YES` *(eliminates **REV-03** UUID approval-status oracle via `/rpc/is_provider_verified`)*
- `public.is_center_publicly_visible(uuid)` → `PUBLIC: NO`, `anon: **NO**`, `authenticated: YES`

---

## 7. Authenticated Compatibility Analysis

| Persona | Workflow | Compatibility Status | Basis |
|---|---|---|---|
| **Authenticated Parent** | Discover published centers (`discoverDaycareCenters`), view center details (`getDaycareDetailData`), browse caregivers (`discoverCaregivers`), read plans/slots/reviews, manage bookings/subscriptions | **STATIC REVIEW PASS** | Authenticated `GRANT SELECT` and `*_authenticated_select_policy TO authenticated` + `is_provider_verified()` / `is_center_publicly_visible()` `EXECUTE TO authenticated` remain 100% preserved. |
| **Authenticated Provider** | View/edit/delete own unpublished & published centers, caregivers, pricing plans, availability slots; review center bookings | **STATIC REVIEW PASS** | `owns_provider_profile(provider_id)` and `owns_center(center_id)` remain enabled for `authenticated` across base-table RLS and triggers. |
| **Authenticated Admin** | View/moderate all centers, caregivers, plans, slots, reviews (`admin_users.is_active = true` + `public.is_admin()`) | **STATIC REVIEW PASS** | `is_admin()` remains enabled for `authenticated` and unchanged in all `*_authenticated_select_policy` and moderation policies. |

---

## 8. Verification SQL & Pre-Deployment Check Status

Created comprehensive read-only verifier `supabase/proposed/20261224014000_safe_public_catalog_views_verify.sql` covering all 19 audit requirements (RLS enablement, all `SELECT` and non-`SELECT` policies, `TO PUBLIC` / unsafe `anon` predicate detector, base-table & column-level grants for `PUBLIC`/`anon`/`authenticated`, view existence/owner/`reloptions`/definitions/sensitive-column guard, and function `SECURITY DEFINER`/`search_path`/`proowner`/`PUBLIC`/`anon`/`authenticated` `EXECUTE` matrix).

| Expected Behavior / Finding Check | Current Live Pre-Apply State | Expected Post-Apply State | Current Verification Status |
|---|---|---|---|
| Anonymous query to `public_daycare_centers`, `public_caregivers`, `public_pricing_plans`, `public_availability_slots`, `public_reviews` returns only published/verified safe columns | Views do not exist yet | `HTTP 200`, only published/verified rows, safe projections | **BLOCKED** (migration unapplied; requires approval + remote apply) |
| Anonymous direct query to base tables (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`) is denied | Currently fails with `401 / 42501 permission denied for function ...` | `HTTP 401 / 42501 permission denied for table ...` | **BLOCKED** (pending approval & apply) |
| `REV-01`: `reviews.parent_id` and `reviews.booking_id` unreachable by `anon` | Unapplied | View omits columns; base table revoked from `anon` | **STATIC REVIEW PASS** / **BLOCKED** live |
| `REV-02`: Sensitive center contact/street/GPS/`provider_id` & `availability_slots.booked_count` unreachable by `anon` | Unapplied | View omits/booleans fields; base tables revoked from `anon` | **STATIC REVIEW PASS** / **BLOCKED** live |
| `REV-03`: Anonymous `/rpc/is_provider_verified` oracle eliminated | Live probe currently returns `200 false` | Returns `401 / 42501 permission denied for function is_provider_verified` | **FAIL** pre-apply / **STATIC REVIEW PASS** in migration |
| `REV-04`: Comprehensive 19-point read-only verifier SQL ready | Script authored in `supabase/proposed/` | Run in Supabase SQL Editor before & after deployment | **STATIC REVIEW PASS** (local SQL inspection; **BLOCKED** live catalog execution without DB connection) |
| Authenticated Parent / Provider / Admin live regression suite | Not yet run post-change | All role-scoped queries pass | **BLOCKED** (no live test credentials/sessions; migration unapplied) |

---

## 9. Potential Regression Risks

1. **Future Unauthenticated Discovery UI:** Any future unauthenticated homepage or public catalog component querying Supabase as `anon` **must** query `public_daycare_centers`, `public_caregivers`, `public_pricing_plans`, `public_availability_slots`, and `public_reviews` instead of the base tables (otherwise it will receive `42501 permission denied for table ...`).
2. **Legacy `20261224000000_public_discovery_rls_fix.sql`:** Must **NOT** be applied before or after `20261224014000_safe_public_catalog_views.sql`, as `20261224000000` would re-create `*_anon_select_policy` rules. Keep `20261224000000` strictly as unapplied audit history (or archive/remove after `20261224014000` is approved).
3. **PostgreSQL Version Assumption for View Options:** `WITH (security_barrier = true, security_invoker = false)` requires PostgreSQL 15+ (standard on current Supabase Cloud projects); if tested against PostgreSQL 14 or older, `security_invoker = false` would need to be omitted (`security_barrier = true` alone defaults to invoker=false).

---

## 10. Remaining Blockers

1. Remote Supabase migration approval (`20261224014000_safe_public_catalog_views.sql` remains staged in `supabase/proposed/`).
2. Read-only execution of `20261224014000_safe_public_catalog_views_verify.sql` inside Supabase SQL Editor (before and after migration).
3. Live anonymous PostgREST tests + authenticated Parent A/B, Provider A/B, and Admin regression tests once applied.

---

## 11. Production Deployment Recommendation

- **Code & SQL Architecture Readiness:** **STATIC REVIEW PASS** — `20261224014000_safe_public_catalog_views.sql` cleanly addresses **FIND-01** and **REV-01 through REV-03**, while `20261224014000_safe_public_catalog_views_verify.sql` addresses **REV-04**.
- **Immediate Production Promotion Status:** **NEEDS REVIEW / HOLD FOR APPROVAL & VERIFICATION** — Present `20261224014000_safe_public_catalog_views.sql` and `20261224014000_safe_public_catalog_views_verify.sql` for approval, run the pre-deployment verifier in Supabase SQL Editor, apply `20261224014000` (without applying `20261224000000`), run the post-deployment verifier, and verify live `anon` + `authenticated` behavior.
