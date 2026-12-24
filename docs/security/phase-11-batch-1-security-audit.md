# Little Steps — Phase 11 Security Track (Batch 1)
## Core Application & Database Security Audit Report

- **Project:** Little Steps — Trusted 24×7 Childcare Platform
- **Audit Scope:** Authentication & Authorization, Supabase RLS & Database Security, OWASP & API Security, Booking & Demo Payment Business Logic Security
- **Audit Date:** 2026-12-24
- **Baseline Deployed Commit:** `64ad873` (`main`)
- **Payment Mode Verified:** **Evaluation / Demo Only** (`payment_provider = 'demo'`, `payment_mode = 'demo'`, `payment_method = 'Demo Payment'`; no real payment gateway, card collection, or UPI collection exists)

---

## A. Executive Summary

Little Steps demonstrates strong foundational database and server-side security engineering: admin authorization is isolated in `public.admin_users`, `process_demo_payment()` enforces server-derived pricing and returns only 10 safe fields (excluding `idempotency_key` and `failure_reason`), private tables and restricted RPCs reject anonymous callers (`401 / 42501`), and `npm audit` reports **0 known dependency vulnerabilities**.

However, **Little Steps is not yet ready for unauthenticated public launch** until **FIND-01** (confirmed live High-severity RLS defect breaking anonymous public daycare discovery) and **FIND-02** (missing HTTP security headers on Vercel responses) are resolved and live authenticated penetration/concurrency tests (currently **BLOCKED** due to lack of dedicated test credentials in this environment) are executed.

| Classification | Count | Notes |
|---|---:|---|
| **PASS** | 8 | Verified live via read-only HTTP/Supabase REST probes or runtime security scans (`npm audit`, route protection, anon isolation) |
| **FAIL** | 4 | Confirmed issues (`FIND-01` High, `FIND-02` Medium, `FIND-03` Medium, `FIND-04` Low) |
| **STATIC REVIEW PASS** | 15 | Verified in TypeScript/SQL source & migration code; requires live authenticated runtime verification |
| **BLOCKED** | 8 | Live authenticated Parent A/B, Provider A/B, Admin, IDOR, and concurrency tests require isolated test sessions |
| **NOT TESTED** | 1 | Dynamic OWASP ZAP / Semgrep / Gitleaks CLI scan (tools not installed in workspace) |
| **Total Checks** | **36** | — |

---

## B. Test Results by Domain

### 1. TEST 1 — Authentication & Authorization Security

| ID | Check | Classification | Evidence / Notes |
|---|---|---|---|
| `T1-01` | Unauthenticated dashboard & checkout redirects | **PASS** | Live `GET` requests to `/parent`, `/provider`, `/admin`, `/parent/bookings`, and `/parent/payments/checkout` return HTTP `307` redirecting to `/login?next=...` with `Cache-Control: private, no-store` (`lib/supabase/proxy.ts`). |
| `T1-02` | Invalid OAuth/OTP callback rejection | **PASS** | Live `GET /auth/callback` without valid `code`/`token_hash` returns HTTP `307` to `/login?error=invalid_callback` (`app/auth/callback/route.ts`). |
| `T1-03` | Session & cookie handling (`getClaims()`, `EPHEMERAL_SESSION_COOKIE`) | **STATIC REVIEW PASS** | `lib/supabase/server.ts`, `lib/supabase/proxy.ts`, and `features/auth/actions.ts` validate JWT claims via `getClaims()`, keep auth cookies server-managed via `@supabase/ssr`, set `httpOnly`/`sameSite: "lax"`/`secure: NODE_ENV === "production"` on `ls_session_ephemeral`, and clear sessions on `logoutAction` and `resetPasswordAction`. |
| `T1-04` | Origin resolution for email verification & recovery links | **FAIL** | **FIND-04 (Low):** `getRequestOrigin()` (`lib/auth/origin.ts`) constructs links using request `x-forwarded-host` / `host` headers without validating against an allowlist or preferring `APP_BASE_URL`. |
| `T1-05` | Server-side role & Admin isolation (`admin_users.is_active`) | **STATIC REVIEW PASS** | `resolveUserAuthContext()` (`lib/auth/roles.ts`), `requireRole()` (`lib/auth/require-role.ts`), and `assertActionRole()` derive roles strictly from Postgres (`admin_users`, `provider_profiles`, `profiles`), ignoring client `user_metadata`. `sanitizeInternalRedirect()` (`lib/auth/redirects.ts`) blocks protocol-relative URLs, `\`, CRLF, and path traversal. |
| `T1-06` | Live Parent A/B login, logout, session expiration & horizontal IDOR | **BLOCKED** | No Parent A/B credentials or active authenticated sessions exist in workspace. |
| `T1-07` | Live Provider A/B login, centre ownership & vertical escalation | **BLOCKED** | No Provider A/B credentials or active authenticated sessions exist in workspace. |
| `T1-08` | Live Admin login & inactive `admin_users.is_active = false` rejection | **BLOCKED** | No Admin credentials/session available (production Admin email `satyamkruk07@gmail.com` was not altered or authenticated). |

### 2. TEST 2 — Supabase RLS & Database Security

| ID | Check | Classification | Evidence / Notes |
|---|---|---|---|
| `T2-01` | Anonymous `SELECT` denied on all 10 private tables | **PASS** | Live anonymous REST `GET` returned `401 / 42501 permission denied for table ...` on `profiles`, `admin_users`, `children`, `provider_profiles`, `provider_documents`, `subscriptions`, `bookings`, `notifications`, `booking_moderation_notes`, and `payments`. |
| `T2-02` | Anonymous direct writes (`POST`) denied | **PASS** | Live anonymous `POST` to `/rest/v1/payments`, `/rest/v1/bookings`, and `/rest/v1/admin_users` returned `401 / 42501 permission denied for table ...`. |
| `T2-03` | Anonymous RPC & trigger execution denied | **PASS** | Live anonymous `POST /rest/v1/rpc/...` returned `401 / 42501 permission denied for function ...` on `process_demo_payment`, `get_provider_payment_summaries`, `create_booking`, `transition_booking_status`, `get_booking_parent_contact`, `authorize_completed_booking_contact`, `create_monthly_subscription`, `transition_subscription_status`, `is_admin`, `owns_provider_profile`, `owns_center`, `has_provider_profile`, `provider_has_active_child_booking`, `can_modify_provider_storage_object`; trigger functions `notify_booking_events` and `guard_payment_changes` returned `404 PGRST202` (unexposed). |
| `T2-04` | Private Storage bucket (`provider-documents`) anonymous block | **PASS** | Live anonymous `GET` to `/storage/v1/object/public/provider-documents/...`, `/storage/v1/object/provider-documents/...`, and `/storage/v1/bucket/provider-documents` failed with `400` (`NoSuchBucket` / `NoSuchKey`). Bucket `provider-documents` is defined `public = false` (`20261210000000_initial_schema.sql`). |
| `T2-05` | Anonymous public catalog discovery (`daycare_centers`, `caregivers`, `pricing_plans`, `availability_slots`, `reviews`) | **FAIL** | **FIND-01 (High):** Live anonymous REST `GET` returned `401 / 42501 permission denied for function owns_provider_profile` (`daycare_centers`) and `permission denied for function owns_center` (`caregivers`, `pricing_plans`, `availability_slots`, `reviews`). Fix staged in `supabase/proposed/20261224000000_public_discovery_rls_fix.sql`. |
| `T2-06` | `SECURITY DEFINER` search path (`SET search_path = ''`) & trigger locks | **STATIC REVIEW PASS** | All `SECURITY DEFINER` functions across all 7 migrations declare `SET search_path = ''`, qualify objects with `public.` / `pg_catalog.` / `storage.`, and revoke `EXECUTE` on trigger/internal helpers from `PUBLIC, anon, authenticated`. |
| `T2-07` | Column-level `payments.idempotency_key` isolation & safe RPC return | **STATIC REVIEW PASS** | `20261221100000_demo_payments.sql` omits `idempotency_key` from `GRANT SELECT (...) ON public.payments TO authenticated`; `20261223225000_demo_payment_safe_rpc_result.sql` replaces composite return type with explicit 10-column `RETURNS TABLE`. |
| `T2-08` | Admin moderation notes (`booking_moderation_notes`) isolation | **STATIC REVIEW PASS** | `20261221000000_booking_workflow_refinements.sql` enables RLS and restricts `SELECT`/`INSERT` strictly to `public.is_admin()` with `UPDATE`/`DELETE` denied. |
| `T2-09` | Live authenticated Parent A/B, Provider A/B, Admin-vs-Parent RLS enforcement | **BLOCKED** | Requires authenticated Supabase JWTs for isolated test accounts. |
| `T2-10` | Live authenticated Storage upload path enforcement & signed URL expiration (120s) | **BLOCKED** | Requires authenticated Provider & Admin test sessions. |

#### Audited Database Inventory Summary
- **Tables (15):** `profiles`, `admin_users`, `children`, `provider_profiles`, `daycare_centers`, `caregivers`, `provider_documents`, `pricing_plans`, `availability_slots`, `subscriptions`, `bookings`, `booking_moderation_notes`, `reviews`, `notifications`, `payments` — **all 15 have RLS enabled**.
- **Storage Buckets (1):** `provider-documents` (`public = false`, 10 MB limit, PDF/JPEG/PNG/WebP only; guarded by `storage_provider_docs_*` policies and `can_modify_provider_storage_object(text)`).
- **Views / Materialized Views:** None defined in `supabase/migrations/`.

### 3. TEST 3 — OWASP Vulnerability & API Security

| ID | Check | OWASP Ref | Classification | Evidence / Notes |
|---|---|---|---|---|
| `T3-01` | Third-party dependency vulnerabilities (`npm audit` & `--omit=dev`) | A03:2025 | **PASS** | `npm audit` and `npm audit --omit=dev` both returned `{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}`. |
| `T3-02` | Secrets & `process.env` hygiene | A04:2025 / A02:2025 | **PASS** | Codebase search across `app/`, `components/`, `features/`, `lib/`, and `types/` confirmed only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are client-exposed (`lib/supabase/env.ts`); no `SERVICE_ROLE` key exists in source; `RESEND_API_KEY` stays confined to `import "server-only"` module `lib/email/admin-notifications.ts`. |
| `T3-03` | HTTP security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `CSP`, `Permissions-Policy`) | A02:2025 | **FAIL** | **FIND-02 (Medium):** Live Vercel probes returned `HSTS` (`max-age=63072000; includeSubDomains; preload`) and omitted `X-Powered-By`, but returned `null` for `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy`. |
| `T3-04` | Application-layer rate limiting / abuse throttling | API4:2023 | **FAIL** | **FIND-03 (Medium):** Next.js Server Actions (`loginAction`, `signupAction`, `forgotPasswordAction`, `processDemoPaymentAction`, `createBookingAction`) lack app-level per-IP/per-user rate limiting beyond upstream Supabase Auth throttling. |
| `T3-05` | SQL injection resistance | A05:2025 | **STATIC REVIEW PASS** | Application queries use `@supabase/supabase-js` PostgREST builders and typed RPC parameters; no raw SQL string concatenation exists in TS/JS or PL/pgSQL dynamic `EXECUTE` statements. |
| `T3-06` | XSS resistance | A05:2025 | **STATIC REVIEW PASS** | Zero `dangerouslySetInnerHTML` usages in app code; `lib/email/admin-notifications.ts` applies `escapeHtml()` on all dynamic email fields; `validateAvatarUrl()` enforces `https:` protocol only (`lib/parent/validation.ts`). |
| `T3-07` | CSRF & Origin verification | A01:2025 | **STATIC REVIEW PASS** | State changes run via Next.js Server Actions (framework `Origin`/`Host` header verification) and `SameSite=Lax` auth cookies; no permissive custom `/api/*` mutation endpoints exist. |
| `T3-08` | Input validation & mass-assignment protection | API3:2023 / API6:2023 | **STATIC REVIEW PASS** | Actions use allowlisted payloads validated server-side; Postgres `BEFORE INSERT`/`UPDATE` triggers overwrite/lock `role`, `verification_status`, `is_background_checked`, `total_price_cents`, `payment_provider`, `payment_mode`, `payment_method`, `amount_cents`, and `created_at`. |
| `T3-09` | SSRF & outbound HTTP requests | A10:2025 | **STATIC REVIEW PASS** | Only outbound server `fetch` targets hardcoded `https://api.resend.com/emails` (`lib/email/admin-notifications.ts`) with an 8s abort timeout; client `avatar_url` is not fetched server-side. |
| `T3-10` | Dynamic DAST / SAST CLI baseline (`OWASP ZAP`, `Semgrep`, `Gitleaks`) | WSTG | **NOT TESTED** | `semgrep`, `gitleaks`, and `zap-baseline.py` are not installed in this environment. |

### 4. TEST 4 — Booking & Demo Payment Business Logic Security

| ID | Check | Classification | Evidence / Notes |
|---|---|---|---|
| `T4-01` | Booking creation ownership, slot validation & deadlock-safe lock order | **STATIC REVIEW PASS** | `create_booking()` (`20261212112000_admin_parent_role_isolation.sql`) rejects `is_admin()`; `handle_booking_insert_and_capacity()` (`20261211000000_security_audit_fixes.sql`) locks in strict order `subscriptions -> daycare_centers -> children -> availability_slots`, validates ownership, published/approved center, future slot, age group, peak physical capacity, monthly hours, and child overlap before incrementing `booked_count`. |
| `T4-02` | Booking lifecycle state machine & contact-privacy boundaries | **STATIC REVIEW PASS** | `handle_booking_update_and_capacity()` prevents Parent self-completion and non-participant/terminal transitions; `transition_booking_status()` stores Admin `p_notes` in `public.booking_moderation_notes`; `get_booking_parent_contact()` requires `accepted` or parent-authorized `completed` booking owned by caller's center or Admin. |
| `T4-03` | `process_demo_payment()` authorization, server pricing, advisory lock & safe 10-field return | **STATIC REVIEW PASS** | `20261223225000_demo_payment_safe_rpc_result.sql` enforces `v_uid IS NOT NULL`, `NOT public.is_admin()`, `profiles.role = 'parent'`, 8–100 char `p_idempotency_key`, `pg_advisory_xact_lock`, key target-mismatch rejection, `FOR UPDATE` row lock on booking/subscription, server-derived `amount_cents`/`currency`/`center_id`, and returns only 10 safe fields (`id`, `booking_id`, `subscription_id`, `amount_cents`, `currency`, `payment_status`, `payment_mode`, `transaction_reference`, `paid_at`, `created_at`). |
| `T4-04` | Simulation-only constraints & booking approval independence | **STATIC REVIEW PASS** | DB constraints lock `payment_provider = 'demo'`, `payment_mode = 'demo'`, `payment_method = 'Demo Payment'`; `process_demo_payment()` never updates `bookings.status`, `subscriptions.status`, or `availability_slots.booked_count`. |
| `T4-05` | Provider summary RPC & Admin monitoring isolation | **STATIC REVIEW PASS** | `get_provider_payment_summaries()` enforces `owns_center(p.center_id)` and omits `user_id`, `idempotency_key`, `failure_reason`, `payment_provider`, `payment_method`, `updated_at`; Admin dashboard labels simulated totals as `DEMO` / `Not real revenue` (`app/admin/payments/page.tsx`). |
| `T4-06` | Live concurrent last-slot booking race test | **BLOCKED** | Requires two simultaneous authenticated Parent sessions & isolated test slot. |
| `T4-07` | Live concurrent `process_demo_payment()` idempotency & retry tests | **BLOCKED** | Requires authenticated Parent session & isolated test booking/subscription. |
| `T4-08` | Live Parent/Provider/Admin payment privacy & receipt IDOR checks | **BLOCKED** | Requires authenticated Parent A/B, Provider A/B, and Admin sessions. |

---

## C. Detailed Findings

### FIND-01 — Anonymous Public Catalog Discovery Blocked by `authenticated`-Only RLS Helpers
- **Severity:** High
- **Verification Status:** Verified (Live remote Supabase REST probe)
- **Affected Component:**
  - Database RLS policies on `public.daycare_centers`, `public.caregivers`, `public.pricing_plans`, `public.availability_slots`, and `public.reviews` ([20261210000000_initial_schema.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261210000000_initial_schema.sql#L2337-L2567)).
- **Evidence (Redacted Probe Output):**
  - `GET /rest/v1/daycare_centers?select=id,name,is_published&limit=5` (as `anon`) → `HTTP 401 {"code":"42501","message":"permission denied for function owns_provider_profile"}`
  - `GET /rest/v1/caregivers`, `pricing_plans`, `availability_slots`, `reviews` (as `anon`) → `HTTP 401 {"code":"42501","message":"permission denied for function owns_center"}`
- **Safe Reproduction Steps:** Issue an unauthenticated `GET` request to `<SUPABASE_URL>/rest/v1/daycare_centers?select=id,name&limit=1` with the public publishable `apikey`.
- **Impact:** Public visitors and unauthenticated discovery views cannot query published daycare centres, caregiver rosters, pricing plans, availability slots, or published reviews. Any future public discovery route will fail closed with `42501`.
- **Recommended Remediation:** Keep `REVOKE ALL ... FROM PUBLIC, anon` intact on `owns_provider_profile()`, `owns_center()`, and `is_admin()`. Split each `TO anon, authenticated` `SELECT` policy into two role-scoped policies: a `TO anon` policy referencing only public visibility predicates (`is_published`/`is_active` and `is_provider_verified`/`is_center_publicly_visible`) and a `TO authenticated` policy preserving existing Parent/Provider/Admin visibility. Staged in [supabase/proposed/20261224000000_public_discovery_rls_fix.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224000000_public_discovery_rls_fix.sql).

### FIND-02 — Missing Defensive HTTP Security Headers on Deployed Responses
- **Severity:** Medium
- **Verification Status:** Verified (Live HTTPS header inspection on deployed Vercel routes)
- **Affected Component:** [next.config.ts](file:///c:/Users/satya/Projects/little-steps/next.config.ts) / Vercel response headers across `/`, `/login`, `/parent/payments/checkout`, `/auth/callback`.
- **Evidence:** Live `GET` checks returned `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, omitted `X-Powered-By`, and returned `Cache-Control: private, no-store` on `/parent/payments/checkout` redirect, while returning `null` for `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy`.
- **Safe Reproduction Steps:** `curl -I https://<deployed-host>/login` and inspect response headers.
- **Impact:** Leaves authentication, payment checkout, and dashboard pages without explicit clickjacking (`X-Frame-Options` / `frame-ancestors`), MIME-sniffing (`nosniff`), or referrer-leakage controls.
- **Recommended Remediation:** Define an explicit `async headers()` configuration in `next.config.ts` setting `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and a compatible `Content-Security-Policy` (allowing WebGL/WASM decoders `'self'` `'wasm-unsafe-eval'` / `'unsafe-inline'` only as required by Next.js/Three.js).

### FIND-03 — Absence of Application-Layer Rate Limiting on Server Actions
- **Severity:** Medium
- **Verification Status:** Verified (Static code inspection)
- **Affected Component:** [features/auth/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts), [features/parent/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts), [proxy.ts](file:///c:/Users/satya/Projects/little-steps/proxy.ts)
- **Evidence:** `loginAction`, `signupAction`, `forgotPasswordAction`, `resendVerificationAction`, `createBookingAction`, and `processDemoPaymentAction` contain no application-layer IP/account throttling. Upstream Supabase GoTrue rate-limits auth endpoints, and `process_demo_payment()` serializes identical `idempotency_key` retries and caps `successful` rows to 1 per target, but an authenticated Parent can still insert unlimited `failed`/`cancelled` demo payment records using new keys or spam booking request/cancellation notifications.
- **Impact:** Automated abuse or credential stuffing relies solely on Supabase Auth defaults; authenticated users could flood `payments` with simulated `failed`/`cancelled` rows or spam `notifications`.
- **Recommended Remediation:** Introduce per-IP / per-user sliding-window rate limiting (e.g., Upstash Redis or a Postgres rate-limit table/guard) on auth Server Actions, `createBookingAction`, and `processDemoPaymentAction` (e.g., max attempts per booking/subscription per hour).

### FIND-04 — Unvalidated `x-forwarded-host` Fallback in `getRequestOrigin()`
- **Severity:** Low
- **Verification Status:** Verified (Static code inspection)
- **Affected Component:** [lib/auth/origin.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/origin.ts#L7-L30)
- **Evidence:** `getRequestOrigin()` trusts `x-forwarded-host` and `x-forwarded-proto` headers directly without validating against `APP_BASE_URL` or a hostname allowlist before building `emailRedirectTo` and `resetPasswordForEmail` `redirectTo` URLs.
- **Impact:** If deployed behind a non-Vercel proxy that does not overwrite `x-forwarded-host`, an attacker could poison generated verification/recovery redirect URLs (mitigated in production by Vercel proxy header sanitization and Supabase Auth Redirect URL allowlists).
- **Recommended Remediation:** Prefer validated `process.env.APP_BASE_URL` / `VERCEL_PROJECT_PRODUCTION_URL` in production and validate fallback `host` headers against an allowlist of trusted origins.

---

## D. Remediation Roadmap (Prioritized)

| Priority | Finding | Action Required | Risk | Retest Plan |
|---|---|---|---|---|
| **P1 (Immediate)** | `FIND-01` | Review and approve [20261224000000_public_discovery_rls_fix.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224000000_public_discovery_rls_fix.sql), apply to Supabase, and run [20261224000000_public_discovery_rls_verify.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224000000_public_discovery_rls_verify.sql). | Low (only splits `TO anon` vs `TO authenticated`; preserves all private restrictions) | Verify anonymous `GET` returns `200` with only published/verified rows while `anon` `EXECUTE` on `owns_provider_profile`/`owns_center`/`is_admin` stays denied. |
| **P2 (Pre-Launch)** | `FIND-02` | Configure `headers()` in `next.config.ts` (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`). | Low-Medium (verify 3D Three.js GLB/WASM decoders under CSP) | Inspect deployed headers via `curl -I` and test homepage 3D canvas + dashboards for zero CSP console violations. |
| **P2 (Pre-Launch)** | `FIND-03` | Add rate limiting for auth actions, booking submissions, and repeated failed/cancelled demo payment attempts. | Low | Verify burst requests beyond threshold return clean 429/throttle feedback without affecting normal UX. |
| **P3 (Hardening)** | `FIND-04` | Pin `getRequestOrigin()` to `APP_BASE_URL` / allowlisted hosts; optionally mirror RLS `provider_id` / `center_id` filters in `features/provider/actions.ts`. | Low | Confirm signup/reset emails carry exact canonical origin even when spoofed `X-Forwarded-Host` header is sent locally. |

---

## E. Technical Verification & Artifacts

### Build & Static Tooling (Executed After All Phase 11 Edits)
- `npx --no-install tsc --noEmit`: **PASS** (0 errors)
- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (`Next.js 16.5.1 (Turbopack)`, 66/66 static/partial routes generated cleanly)
- `npm audit` / `npm audit --omit=dev`: **PASS** (0 vulnerabilities)
- `git status --short`: Working tree contains only the 11 Phase 11 accessibility/copy fixes + 2 staged proposed SQL files in `supabase/proposed/` + this report; **nothing committed or pushed during this audit**.

### Key Files Inspected
- Auth & Middleware: `proxy.ts`, `lib/supabase/proxy.ts`, `lib/supabase/server.ts`, `lib/supabase/client.ts`, `lib/supabase/env.ts`, `lib/auth/origin.ts`, `lib/auth/redirects.ts`, `lib/auth/require-role.ts`, `lib/auth/require-user.ts`, `lib/auth/roles.ts`, `app/auth/callback/route.ts`, `features/auth/actions.ts`
- Parent / Provider / Admin Backend & UI: `lib/parent/queries.ts`, `lib/parent/validation.ts`, `features/parent/actions.ts`, `features/parent/components/DaycareBookingPanel.tsx`, `features/parent/components/DemoCheckoutPanel.tsx`, `features/parent/components/SubscriptionPanels.tsx`, `app/parent/payments/checkout/page.tsx`, `app/parent/payments/receipt/[id]/page.tsx`, `app/parent/bookings/[id]/page.tsx`, `features/provider/queries.ts`, `features/provider/actions.ts`, `features/provider/components/DocumentUploadManager.tsx`, `app/provider/bookings/[id]/page.tsx`, `features/admin/queries.ts`, `features/admin/actions.ts`, `app/admin/bookings/[id]/page.tsx`, `app/admin/payments/page.tsx`, `lib/email/admin-notifications.ts`
- Migrations: All 7 applied migrations in `supabase/migrations/` (`20261210000000` through `20261223225000`)

### Proposed SQL Migrations (Unapplied)
- `supabase/proposed/20261224000000_public_discovery_rls_fix.sql`
- `supabase/proposed/20261224000000_public_discovery_rls_verify.sql`
