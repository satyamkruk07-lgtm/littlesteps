# Little Steps — Phase 11 (Batch 1) Security Remediation Plan

- **Companion Report:** [phase-11-batch-1-closure-audit.md](file:///c:/Users/satya/Projects/little-steps/docs/security/phase-11-batch-1-closure-audit.md)
- **Objective:** Sequence the remaining approved actions required to close Batch 1 cleanly before starting Batch 2.

---

## Step 1 — Apply Consolidated Database Security & Privacy Migration (`FIND-01` + Privacy Controls)

- **Target Candidate:** `supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql`
- **Do NOT Apply:** `20261224000000_*`, `20261224014000_*`, or `20261224015000_*`.
- **Actions (Requires Explicit User Approval):**
  1. Run [20261224020000_public_catalog_privacy_and_views_verify.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql) before migration to capture baseline.
  2. Move `20261224020000_public_catalog_privacy_and_views_consolidated.sql` to `supabase/migrations/` and apply (`supabase db push` or approved SQL Editor execution).
  3. Re-run `20261224020000_public_catalog_privacy_and_views_verify.sql` (confirming all 11 read-only queries pass: `rls_enabled = true`, exact allowlists match `true`, `anon_select = false` on base tables & `provider_profiles`, `anon_select = true` on all 5 views, active `pg_trigger` guards enabled).
  4. Sign into `/admin` as active Admin and approve valid legacy daycare descriptions, caregiver background checks/bios, and reviews that were safely held pending during non-destructive backfill.

---

## Step 2 — Deploy Local Security Header & Host Origin Hardening (`FIND-02` & `FIND-04`)

- **Already Implemented Locally:**
  - `next.config.ts`: HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy-Report-Only`.
  - `lib/auth/origin.ts` & `lib/auth/trusted-origin.ts`: Canonical env origin precedence (`APP_BASE_URL` / Vercel URLs) with strict allowlisting rejecting arbitrary `X-Forwarded-Host` injection.
  - `lib/parent/queries.ts` & `features/provider/queries.ts`: Fail-closed pre-migration fallbacks and published-only provider review visibility.
- **Verification After Approval & Deployment:**
  1. Verify `APP_BASE_URL` in Vercel Production environment variables matches `https://littlesteps-03.vercel.app`.
  2. Probe `https://littlesteps-03.vercel.app/` and `/login`, `/signup`, `/forgot-password`, `/parent/payments/checkout`, `/auth/callback` via HTTP `GET` to confirm headers are live.
  3. Load homepage 3D canvas (`Three.js` / DRACO / Basis WASM / GSAP) and dashboards in Chrome DevTools Console to confirm zero CSP violation reports, then switch `Content-Security-Policy-Report-Only` to enforcing `Content-Security-Policy`.

---

## Step 3 — Implement Distributed Rate Limiting (`FIND-03`)

Because Vercel serverless functions do not share memory across invocations, select **one** approved distributed design (do not use in-memory `Map` limits in production):

| Option | Coverage | Cost / Dependency Impact | Recommended Scope |
|---|---|---|---|
| **Option 1 (Recommended Hybrid):** **Vercel WAF Rate Limiting** (Edge IP limits) + **Postgres Per-User Sliding Window RPC** | Covers unauthenticated auth routes (`/login`, `/signup`, `/forgot-password`), search pages, AND authenticated Server Actions (`createBookingAction`, `processDemoPaymentAction`, `createReviewAction`) | Zero third-party npm packages; Vercel Pro/Enterprise WAF rules (or **Upstash Redis** free/pay-as-you-go REST tier if on Hobby plan, ~$0–$10/mo low traffic) + zero-cost Supabase Postgres RPC for authenticated `auth.uid()` quotas | Auth routes: e.g., 10 req/min/IP; Demo checkout failed/cancelled attempts: max 10 attempts/hr/user; Booking requests: max 10/hr/user |
| **Option 2:** **Upstash Redis (`@upstash/ratelimit`)** | Covers all unauthenticated & authenticated Server Actions uniformly by IP + `auth.uid()` | Adds 2 packages (`@upstash/ratelimit`, `@upstash/redis`) and Upstash Redis account/env secrets (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) | Ideal if hosting tier lacks custom Vercel WAF rate-limit rules |

**Prerequisite Before Implementing:** User decision on Vercel WAF / Upstash Redis budget approval vs Postgres-only authenticated quota table (`app_rate_limits` via `SECURITY DEFINER` RPC).

---

## Step 4 — Optional Deeper Privacy Hardening (Post-Batch 1 / Pre-Public Scale)

- Move unapproved Provider-draft fields (`daycare_centers.description`, `caregivers.bio`) into a Provider/Admin-only draft column/table if direct authenticated Parent PostgREST table inspection (`GET /rest/v1/daycare_centers?select=description`) must also be prevented at the database column level.
- Add `Cache-Control: private, no-store` explicitly on early error redirects in `app/auth/callback/route.ts` lines 60 and 123.

---

## Step 5 — Execute Blocked Live Authenticated, Concurrency & DAST Verification

Provision 6 isolated synthetic test accounts (`Parent A`, `Parent B`, `Provider A`, `Provider B`, `Active Admin`, `Inactive Admin` with `is_active = false`) in `little-steps-dev` and execute:
1. Live Auth & RBAC isolation matrix (login, logout, password reset expiry, Parent A/B IDOR, Provider A/B IDOR, Inactive Admin `42501` rejection).
2. Live Storage upload path isolation (`provider-documents`) + 120-second signed URL expiration check.
3. Live simultaneous last-slot booking race test (`create_booking` capacity & lock safety).
4. Live concurrent `process_demo_payment()` same-key / cross-target / failed / cancelled / duplicate-success tests + `get_provider_payment_summaries()` scoping check.
5. Automated `npm audit`, `gitleaks`, `semgrep`, and staging OWASP ZAP baseline scan.
