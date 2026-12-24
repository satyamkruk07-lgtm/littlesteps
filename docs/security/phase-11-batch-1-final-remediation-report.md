# Little Steps — Phase 11 (Batch 1)
## Final Remediation, Security Hardening & Pre-Batch-2 Readiness Report

- **Project:** Little Steps — Trusted 24×7 Childcare Platform (`c:\Users\satya\Projects\little-steps`)
- **Branch / Deployed Baseline:** `main` / deployed commit `64ad873`
- **Verification Mode:** Static Code & SQL Audit + Local Production Build + Synthetic Unit Security Tests + Local `next start` HTTP Header Verification
- **Remote & Deployment Status:** Zero remote SQL mutations, zero `supabase db push`, zero applied historical migration changes, zero historical proposal overwrites (`20261224000000_*`, `20261224014000_*`, `20261224015000_*` untouched), zero git commits/pushes, zero Vercel deployments.
- **Batch 1 Acceptance Decision:** **NOT COMPLETE — READY FOR CONTROLLED DEPLOYMENT & LIVE VERIFICATION ONCE PREREQUISITES ARE MET** *(all identified Critical/High weaknesses have completed code and/or proposed SQL implementations locally, while live database apply, Upstash Redis provisioning/deployment, and live isolated multi-role verification remain **BLOCKED** pending approval)*.

---

## 1. Draft-Data Exposure Remediation

- **Status:** **STATIC REVIEW PASS** (Proposed SQL + SSR Code) / **BLOCKED** live (consolidated SQL unapplied remotely)
- **Root Cause Closed:** PostgreSQL RLS evaluates rows rather than individual columns. Under prior policies granting Parents row-level `SELECT` access on published `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, and `reviews` base tables, an authenticated Parent could issue direct PostgREST `GET` requests selecting unapproved draft `daycare_centers.description`, `caregivers.bio`, internal rejection notes (`description_rejection_reason`, `bio_rejection_reason`), admin reviewer IDs (`bg_verified_by`), private contact fields (`contact_phone`, `contact_email`, `address_line1`), and raw slot capacities (`capacity`, `booked_count`).
- **Remediated Database Design ([20261224020000_public_catalog_privacy_and_views_consolidated.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql)):**
  - `daycare_centers_authenticated_select_policy`: restricted to `public.owns_provider_profile(provider_id) OR public.is_admin()`. Ordinary Parents now have **zero** direct base-table `SELECT` access to `public.daycare_centers`.
  - `caregivers_authenticated_select_policy`: restricted to `public.owns_center(center_id) OR public.is_admin()`. Ordinary Parents have **zero** direct base-table `SELECT` access to `public.caregivers`.
  - `availability_slots_authenticated_select_policy`: restricted to `public.owns_center(center_id) OR public.is_admin()`.
  - `pricing_plans_authenticated_select_policy`: restricted to `public.owns_center(center_id) OR public.is_admin() OR EXISTS (... own bookings ...) OR EXISTS (... own subscriptions ...)`.
  - `reviews_authenticated_select_policy`: restricted to `(SELECT auth.uid()) = parent_id OR (public.owns_center(center_id) AND is_published = true AND moderation_status = 'approved' AND moderated_by IS NOT NULL) OR public.is_admin()`.
  - Added strictly scoped `SECURITY DEFINER` RPC `public.get_parent_booking_centers(p_center_ids uuid[])` returning **only** `(id, name, city, state, address_line1, is_24_7)` strictly for centers referenced by the caller's own `bookings`, `subscriptions`, `payments`, or `reviews` — masking `address_line1` to `NULL` unless the caller holds a `booking` at that center, and never returning `description`, `approved_description`, `contact_phone`, `contact_email`, or `total_capacity`.

---

## 2. Parent Safe-View Query Migration

- **Status:** **STATIC REVIEW PASS** / **BLOCKED** live E2E
- **Migrated Queries ([lib/parent/queries.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/queries.ts)):**
  - `discoverDaycareCenters()` -> queries `public_daycare_centers`, `public_pricing_plans`, `public_reviews`, `public_availability_slots`.
  - `getDaycareDetailData()` -> queries `public_daycare_centers`, `public_pricing_plans`, `public_availability_slots`, `public_caregivers`, `public_reviews`, plus Parent-owned `children` and `subscriptions`.
  - `discoverCaregivers()` & `getCaregiverDetail()` -> query `public_caregivers`, `public_daycare_centers`, and `public_pricing_plans`.
  - `getParentSubscriptionsPageData()` (`monthlyPlans`) -> queries `public_pricing_plans` + `public_daycare_centers`.
  - Parent own records (`getParentOverviewData`, `getParentBookings`, `getParentBookingDetail`, `getParentSubscriptionsPageData`, `getParentSubscriptionDetail`, `getParentReviewsPageData`, `getParentPayments`, `getParentPaymentDetail`) resolve center names/cities via `supabase.rpc("get_parent_booking_centers", ...)` without relying on base-table `daycare_centers` joins.
  - Pre-migration compatibility fallback activates strictly on `isMissingRelationOrRpcError()` (`42P01`, `42883`, `PGRST205`, `PGRST202`, missing table/schema cache) and `isMissingColumnError()` (`42703`) so post-migration errors fail closed and never expose raw `description` or `bio`.
- **UI Alignment ([DaycareCard.tsx](file:///c:/Users/satya/Projects/little-steps/components/parent/DaycareCard.tsx), [app/parent/daycare/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/%5Bid%5D/page.tsx), [DaycareBookingPanel.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareBookingPanel.tsx), [app/parent/bookings/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/bookings/%5Bid%5D/page.tsx)):** Removes unbooked street addresses and raw room capacity/headcounts from discovery/detail cards while showing `Available` vs `Fully Booked` from `public_availability_slots.has_availability`.

---

## 3. Provider & Admin Access Preservation

- **Status:** **STATIC REVIEW PASS**
- **Provider:** Retains full ownership `SELECT`/`INSERT`/`UPDATE`/`DELETE` via `owns_provider_profile(provider_id)` and `owns_center(center_id)` on own drafts, caregivers, pricing plans, availability slots, bookings, and subscriptions; `getProviderReviews()` filters `is_published = true` alongside RLS so pending/rejected reviews are hidden until Admin approval; payment summaries continue reading strictly via `get_provider_payment_summaries()`.
- **Admin:** Retains oversight across all moderation tables and RPCs (`admin_moderate_center_description`, `admin_moderate_caregiver`, `admin_moderate_review`, `transition_booking_status`, `transition_subscription_status`) strictly via active `admin_users.is_active = true` (`public.is_admin()`).

---

## 4. FIND-01 SQL & Verifier Findings

- **Status:** **STATIC REVIEW PASS** (Proposed SQL & Verifier Ready; Remote Apply **BLOCKED**)
- **Safe Public Views (5):** Exact ordered column allowlists (`public_daycare_centers` 10 cols, `public_caregivers` 8 cols, `public_pricing_plans` 8 cols, `public_availability_slots` 6 cols, `public_reviews` 5 cols), `security_barrier = true, security_invoker = false`, no `SELECT *`, no `parent_id`/`booking_id`/contact/street/capacity headcounts, and strict joins requiring `dc.is_published = true` and `pp.verification_status = 'approved'`.
- **Grants & Helper Isolation:** `REVOKE ALL ... FROM PUBLIC, anon` on `provider_profiles`, `daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`, `content_moderation_logs`, `user_action_rate_limits`, and all 7 ownership/visibility helper functions.
- **Verifier ([20261224020000_public_catalog_privacy_and_views_verify.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql)):** 11 read-only queries validating RLS enablement/force state, moderation schema/constraints, broad-parent base-table `SELECT` flags, cross-schema helper policies, role inheritance, `PUBLIC`/`anon`/`authenticated` DML matrix, zero column privileges for `PUBLIC`/`anon`, view security/owners/`BYPASSRLS`/approved-content filters, exact column allowlists, helper/RPC security matrix, and active `pg_trigger` moderation/payment guards.

---

## 5. FIND-03 Rate-Limit Architecture

- **Design ([rate-limit-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit-core.ts) & [rate-limit.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit.ts)):**
  - **IP / Unauthenticated Actions (`login`, `signup`, `forgot_password`, `verification_resend`, `search`):** Upstash Redis REST `/pipeline` (`INCR` + `EXPIRE ... NX` + `TTL`) using trusted platform IP headers (`x-vercel-forwarded-for` -> `cf-connecting-ip` -> `x-real-ip` -> rightmost `x-forwarded-for`, resisting client-spoofed headers).
  - **Authenticated User Quotas (`booking_create`, `booking_cancel`, `subscription_create`, `demo_payment_attempt`, `review_create`, `provider_mutation`, `admin_mutation`, `reset_password`):** Uses Upstash Redis if configured, else automatically executes atomic PostgreSQL RPC `public.consume_authenticated_rate_limit(p_action, p_limit, p_window_seconds)` backed by `public.user_action_rate_limits` and `pg_advisory_xact_lock`.
  - **Database-Level Payment Abuse Ceiling:** `guard_payment_changes()` (`BEFORE INSERT` on `public.payments`) enforces a 10-attempt/hour per-user ceiling under advisory lock even if an authenticated caller hits `process_demo_payment` directly via PostgREST with fresh UUID idempotency keys, while preserving idempotent retries of existing keys.
  - **Production Fail-Safe Semantics:** Module-level in-memory store is strictly disabled when `NODE_ENV === "production"`. If distributed backends are unconfigured or fail in production, `evaluateRateLimit()` fails **closed** (`allowed: false`, generic error message, zero leaked infra details) unless break-glass `RATE_LIMIT_DEGRADED_MODE=allow` is explicitly set.

---

## 6. Rate-Limit Implementation Status

- **Status:** **STATIC REVIEW PASS + UNIT VERIFIED** (Code & SQL Complete) / **BLOCKED** for Production Activation (requires `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` for IP limits and `20261224020000` SQL apply for Postgres quotas)
- **Integrated Callers:**
  - Auth ([features/auth/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts)): `loginAction` (10/min/IP), `signupAction` (5/hr/IP), `forgotPasswordAction` (5/hr/IP), `resendVerificationAction` (5/hr/account), `resetPasswordAction` (5/hr/user).
  - Parent ([features/parent/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts)): `createBookingAction` (10/hr/user), `cancelBookingAction` (15/hr/user), `createSubscriptionAction` (10/hr/user), `demo_payment_attempt` (10/hr/user + DB trigger guard), `createReviewAction` (5/hr/user).
  - Provider ([features/provider/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts)): center create/update, caregiver create/update, document upload prepare, slot creation (40/hr/user).
  - Admin ([features/admin/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/admin/actions.ts)): document signed URL, center description moderation, caregiver moderation, booking transitions, review moderation (90/hr/admin).
  - Search ([app/parent/daycare/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/page.tsx), [app/parent/caregivers/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/caregivers/page.tsx)): filtered search requests (60/min/IP).

---

## 7. FIND-02 HTTP Security Header Configuration

- **Status:** **PASS** Locally (`next start` probe across 6 routes) / **FAIL** on Live Deployed Commit `64ad873` Until Deployed
- **Configuration ([next.config.ts](file:///c:/Users/satya/Projects/little-steps/next.config.ts)):**
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (`NODE_ENV === "production"`)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `Content-Security-Policy-Report-Only`: `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co <NEXT_PUBLIC_SUPABASE_URL origin/wss>; worker-src 'self' blob:`

---

## 8. FIND-04 Trusted-Origin Configuration

- **Status:** **PASS** (Local Fix + `5/5` Scenario Tests Passed; Pending Vercel Deploy)
- **Configuration ([trusted-origin.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/trusted-origin.ts), [origin.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/origin.ts)):** Canonical env precedence (`APP_BASE_URL` -> `NEXT_PUBLIC_APP_URL` -> `VERCEL_PROJECT_PRODUCTION_URL` -> preview `VERCEL_URL`/`VERCEL_BRANCH_URL`), explicit allowlist (`TRUSTED_APP_ORIGINS` or non-prod loopback only), strict header parser rejecting commas/userinfo/CRLF, and fail-closed production error if unconfigured.

---

## 9. Authentication Test Matrix

| Flow | Result | Notes |
|---|---|---|
| Protected route `307` redirects & `no-store` (`proxy.ts`) | **PASS** | Verified locally via `next start` & deployed `64ad873` (`/parent/payments/checkout` -> `/login`) |
| Invalid `/auth/callback` rejection | **PASS** | Verified locally (`307 -> /login?error=invalid_callback`) & deployed |
| Open-redirect & cross-role redirect sanitization (`redirects.ts`) | **PASS** | `8/8` unit assertions passing |
| Trusted origin resolution (`FIND-04`) | **PASS** | `5/5` scenarios passing |
| Live Signup / Email Verification / Login / Logout / Reset Expiry | **BLOCKED** | Requires isolated synthetic test identities |
| Live Horizontal/Vertical RBAC & Inactive Admin (`is_active=false`) | **BLOCKED** | Requires isolated Parent A/B, Provider A/B, Active/Inactive Admin accounts |

---

## 10. Booking Security Test Matrix

| Check | Result | Notes |
|---|---|---|
| Parent-only `create_booking` & `NOT public.is_admin()` (`20261212112000`) | **STATIC REVIEW PASS** | Enforced in RPC + RLS |
| Deterministic lock hierarchy & atomic slot capacity (`20261211000000`) | **STATIC REVIEW PASS** | `subscriptions -> daycare_centers -> children -> availability_slots` |
| State machine, contact shield & Admin moderation notes (`20261221000000`) | **STATIC REVIEW PASS** | `booking_moderation_notes` isolated from Parent/Provider |
| Live simultaneous last-slot race test | **BLOCKED** | Requires two concurrent Parent sessions + isolated slot |

---

## 11. Demo Payment Test Matrix

| Check | Result | Notes |
|---|---|---|
| Simulation-only DB constraints & Demo/Receipt notices | **PASS** (Static UI/SQL) | `payment_provider='demo'`, `payment_mode='demo'`, `payment_method='Demo Payment'` |
| Safe 10-field RPC result (`20261223225000`) | **STATIC REVIEW PASS** | Excludes `idempotency_key` & `failure_reason` |
| Server-derived pricing, Admin block & Parent role guard | **STATIC REVIEW PASS** | Enforced inside `process_demo_payment()` |
| Advisory-lock idempotency + 10/hr failed/cancelled cap | **STATIC REVIEW PASS** + **UNIT PASS** | Next.js `checkRateLimit` + DB `guard_payment_changes()` trigger ceiling |
| Provider scoped `get_provider_payment_summaries()` | **STATIC REVIEW PASS** | Enforces `owns_center(center_id)` |
| Live concurrent same-key / cross-target / failed retry tests | **BLOCKED** | Requires authenticated Parent session in isolated env |

---

## 12. Dependency & Secret Scans

- **`npm audit --omit=dev`:** **PASS** (`found 0 vulnerabilities`).
- **`npm audit`:** **PASS** (`found 0 vulnerabilities`).
- **Source Secret Inspection:** Zero `SERVICE_ROLE` references in source; client env restricted to `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`lib/supabase/env.ts`); `RESEND_API_KEY` confined to `"server-only"` module `lib/email/admin-notifications.ts`; `.env.local` values never exposed.
- **External CLI Scanners (`Gitleaks`, `Semgrep`, `CodeQL`, `OWASP ZAP`):** **NOT TESTED** — none of these CLI binaries are installed locally. Recommended CI addition: GitHub Actions workflows for `gitleaks/gitleaks-action`, `returntocorp/semgrep-action`, GitHub `codeql-action`, and `zaproxy/action-baseline` against Vercel Preview URLs.

---

## 13. Regression Results

- Verified all Parent, Provider, Admin, and Public flows statically against the safe public view migration (`types/parent.ts`, `types/provider.ts`, `lib/parent/queries.ts`, `DaycareCard.tsx`, `DaycareBookingPanel.tsx`, `app/parent/daycare/[id]/page.tsx`, `app/parent/bookings/[id]/page.tsx`, `features/provider/queries.ts`, `features/admin/actions.ts`, `features/admin/components/AdminReviewsList.tsx`).
- Verified `next build` compiled and generated all **66/66** App Router routes with zero import, type, or bundler errors.
- Live browser interactive regression flows across dashboards: **BLOCKED** pending remote SQL apply (`20261224020000`), Vercel deployment, and synthetic test credentials.

---

## 14. TypeScript Results

- **`npx --no-install tsc --noEmit`:** **PASS** (exit code `0`).

---

## 15. ESLint Results

- **`npm run lint`:** **PASS** (exit code `0`, 0 errors, 0 warnings).

---

## 16. Production Build Results

- **`npm run build`:** **PASS** (`Next.js 16.5.1 (Turbopack)`, compiled in `2.2s`, TypeScript in `18.3s`, `66/66` static/partial/dynamic routes built).
- **Local `next start` Header Probe:** Verified `200`/`307` and all 6 security headers across `/`, `/login`, `/signup`, `/forgot-password`, `/parent/payments/checkout`, and `/auth/callback`.

---

## 17. Files Modified or Created in This Batch 1 Final Remediation

- [supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql)
- [supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql)
- [types/parent.ts](file:///c:/Users/satya/Projects/little-steps/types/parent.ts) & [types/provider.ts](file:///c:/Users/satya/Projects/little-steps/types/provider.ts)
- [lib/parent/queries.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/queries.ts)
- [components/parent/DaycareCard.tsx](file:///c:/Users/satya/Projects/little-steps/components/parent/DaycareCard.tsx)
- [app/parent/daycare/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/%5Bid%5D/page.tsx)
- [app/parent/bookings/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/bookings/%5Bid%5D/page.tsx)
- [features/parent/components/DaycareBookingPanel.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareBookingPanel.tsx)
- [lib/security/rate-limit-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit-core.ts) & [lib/security/rate-limit.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit.ts)
- [features/auth/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts)
- [features/parent/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts)
- [features/provider/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts) & [features/provider/queries.ts](file:///c:/Users/satya/Projects/little-steps/features/provider/queries.ts)
- [features/admin/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/admin/actions.ts) & [features/admin/components/AdminReviewsList.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/AdminReviewsList.tsx)
- [app/parent/daycare/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/page.tsx) & [app/parent/caregivers/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/caregivers/page.tsx)
- [next.config.ts](file:///c:/Users/satya/Projects/little-steps/next.config.ts), [lib/auth/trusted-origin.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/trusted-origin.ts), [lib/auth/origin.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/origin.ts), [.env.example](file:///c:/Users/satya/Projects/little-steps/.env.example)
- [docs/security/phase-11-batch-1-final-remediation-report.md](file:///c:/Users/satya/Projects/little-steps/docs/security/phase-11-batch-1-final-remediation-report.md) & [docs/security/phase-11-batch-1-live-test-playbook.md](file:///c:/Users/satya/Projects/little-steps/docs/security/phase-11-batch-1-live-test-playbook.md)

---

## 18. Proposed SQL Files

- **Single Consolidated Candidate (Unapplied):**
  - `supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql`
  - `supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql`
- **Historical Proposals Preserved Untouched:** `20261224000000_*`, `20261224014000_*`, `20261224015000_*`.

---

## 19. Required Environment Configuration Names Only

- Public client-safe: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- Trusted origin (`FIND-04`): `APP_BASE_URL` (plus optional `TRUSTED_APP_ORIGINS`)
- Email notifications: `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL`
- Distributed rate limiting (`FIND-03`): `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (and optional temporary break-glass `RATE_LIMIT_DEGRADED_MODE` only if explicitly needed before Upstash provisioning)

---

## 20. External Service & Cost Decisions

- **PostgreSQL Authenticated Quota (`consume_authenticated_rate_limit` + `payments` trigger ceiling):** `$0` additional cost (uses existing Supabase PostgreSQL instance).
- **IP / Unauthenticated Distributed Rate Limiting (`FIND-03`):**
  - Requires either **Upstash Redis** (REST tier: Free tier covers up to 10k commands/day / 500k commands/month or Pay-As-You-Go ~$0.20 per 100k commands) **OR** **Vercel WAF Rate Limiting** (requires Vercel Pro/Enterprise plan + Edge rules).
  - Because no paid subscription or external Redis credentials exist yet, production activation of IP rate limiting is **BLOCKED** pending approval/provisioning (enforced safely fail-closed in production when unconfigured unless `RATE_LIMIT_DEGRADED_MODE=allow` is deliberately opted into).

---

## 21. Live Tests Still Blocked

1. Anonymous `public_*` view access & Parent base-table `42501`/`0-row` isolation via direct PostgREST.
2. Live deployed HTTPS security header & canonical origin checks (`littlesteps-03.vercel.app`) + Three.js/WebGL CSP console audit.
3. Live Authentication & RBAC matrix across Parent A/B, Provider A/B, Active Admin, Inactive Admin (`is_active = false`), and Storage 120s signed URL expiration.
4. Live booking last-slot concurrency and demo payment concurrency (`process_demo_payment` same-key, cross-target, failed/cancelled flood cap, duplicate success).
5. External CLI security scanners (`gitleaks`, `semgrep`, OWASP ZAP staging baseline).

---

## 22. Exact Prerequisites for Batch 1 Closure

1. Review & approve promotion/application of `20261224020000_public_catalog_privacy_and_views_consolidated.sql` -> run `20261224020000_public_catalog_privacy_and_views_verify.sql` -> approve legacy content in `/admin`.
2. Approve & provision Upstash Redis REST env vars (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) + verify `APP_BASE_URL` on Vercel.
3. Commit and deploy approved Batch 1 changes to Vercel -> run post-deployment header & CSP verification (`phase-11-batch-1-live-test-playbook.md`).
4. Execute all live multi-role & concurrency tests using isolated synthetic test accounts (`phase-11-batch-1-live-test-playbook.md`).
