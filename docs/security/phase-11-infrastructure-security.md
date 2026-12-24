# Little Steps — Phase 11 (Batch 2, TEST 6)
## Infrastructure, Deployment & Supply-Chain Security Audit

- **Target Environment:** Local Workspace `C:\Users\satya\Projects\little-steps` (`main`) + Low-Impact Edge Inspection of `https://littlesteps-03.vercel.app` (deployed baseline `64ad873`)
- **Access Constraints:** Direct access to Vercel Project Settings, Supabase Dashboard billing/network/SSL panels, and GitHub Repository Branch Protection settings is **unavailable**; live infrastructure checks requiring console access are marked **BLOCKED**.

---

## 6.1 Hosting & Deployment Architecture (Vercel & Supabase)

- **Observed Baseline (`64ad873` vs Current Workspace):**
  - Production URL `https://littlesteps-03.vercel.app` is served by Vercel Edge (`server: Vercel`, `x-vercel-id: bom1::...` Mumbai edge PoP observed).
  - Repository currently has **no** `vercel.json` or committed `.vercel/project.json`.
  - **Deployment Lag (`FAIL` on Live URL until Batch 1 is deployed):** Live deployment `64ad873` does **not** yet contain Batch 1 security fixes (`next.config.ts` security headers, `lib/auth/trusted-origin.ts`, `lib/security/rate-limit*.ts`, safe public view queries) nor unapplied SQL `supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql`.

---

## 6.2 Environment Variable & Secret Hygiene

- **Verified Safe Practices (`PASS`):**
  - `.gitignore` excludes `.env*` (while preserving `!.env.example`), `.vercel`, `/supabase/manual/`, and `*.pem`.
  - Client-exposed Supabase configuration (`lib/supabase/env.ts`, `lib/supabase/client.ts`) strictly reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only.
  - Zero `SERVICE_ROLE` / `SUPABASE_SERVICE_ROLE_KEY` references exist anywhere in application source code.
  - Email delivery (`RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL`) is confined inside `"server-only"` module [lib/email/admin-notifications.ts](file:///c:/Users/satya/Projects/little-steps/lib/email/admin-notifications.ts).
  - [.env.example](file:///c:/Users/satya/Projects/little-steps/.env.example) documents safe variable names (`APP_BASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_DEGRADED_MODE`) with zero committed secret values.
- **Unverified / Blocked:** Exact Vercel Production vs Preview secret separation, secret rotation cadence, and whether `UPSTASH_REDIS_REST_*` or `APP_BASE_URL` are configured in Vercel Project Settings (**BLOCKED**).

---

## 6.3 Production, Preview & Local Isolation

- **Application Code (`PASS` locally):**
  - [trusted-origin.ts](file:///c:/Users/satya/Projects/little-steps/lib/auth/trusted-origin.ts) resolves canonical origin deterministically (`APP_BASE_URL` -> `NEXT_PUBLIC_APP_URL` -> `VERCEL_PROJECT_PRODUCTION_URL` -> preview `VERCEL_URL` / `VERCEL_BRANCH_URL`), allows loopback only when `NODE_ENV !== "production"`, and rejects unallowlisted / spoofed `Host` / `X-Forwarded-Host` values.
- **Database Environment Isolation Risk (`NEEDS REVIEW` / `BLOCKED`):**
  - `supabase/.temp/project-ref` shows a single linked remote project reference; there is no verified separate staging Supabase project for automated Preview deployments or synthetic security testing. If Vercel Preview deployments connect to the production Supabase database, synthetic tests or preview bugs could contaminate real data.

---

## 6.4 TLS / HTTPS & Supabase Network Configuration

- **Observed Low-Impact Edge Probe against `littlesteps-03.vercel.app` (2026-12-24):**
  - `HEAD http://littlesteps-03.vercel.app/` -> **`HTTP/1.0 308 Permanent Redirect`** with `Location: https://littlesteps-03.vercel.app/` (**PASS**).
  - `HEAD https://littlesteps-03.vercel.app/` -> **`200 OK`**, negotiated **`TLSv1.3`**, cipher **`TLS_AES_128_GCM_SHA256`**, certificate CN **`*.vercel.app`** issued by **Google Trust Services** (valid through Jan 29 2027) (**PASS**).
- **Local Supabase Config Template (`supabase/config.jsonc` — Info Only, Not Remote Proof):**
  - Local CLI config template shows `db.major_version = 17`, `db.network_restrictions.enabled = false`, `db.ssl_enforcement` commented out, `auth.jwt_expiry = 3600`, `auth.enable_refresh_token_rotation = true` (`reuse_interval: 10`), `auth.enable_anonymous_sign_ins = false`, `auth.mfa.totp.enroll_enabled = false`.
  - Remote production Postgres SSL enforcement (`ssl_enforcement`), Auth password/leaked-password checks, and IP network restrictions cannot be verified without Supabase dashboard access (**BLOCKED**).

---

## 6.5 HTTP Security Headers & CSP Readiness

| Header | Live `64ad873` (`https://littlesteps-03.vercel.app/`) | Local Batch 1 (`next.config.ts` via `next start`) | Security Assessment & Notes |
|---|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | `max-age=63072000; includeSubDomains; preload` *(prod)* | **PASS** on both live edge & local prod build |
| `X-Content-Type-Options` | *Missing* | `nosniff` | **FAIL** live until Batch 1 deployed |
| `X-Frame-Options` | *Missing* | `DENY` | **FAIL** live until Batch 1 deployed |
| `Referrer-Policy` | *Missing* | `strict-origin-when-cross-origin` | **FAIL** live until Batch 1 deployed |
| `Permissions-Policy` | *Missing* | `camera=(), microphone=(), geolocation=()` | **FAIL** live until Batch 1 deployed |
| `Content-Security-Policy-Report-Only` | *Missing* | Present ([next.config.ts](file:///c:/Users/satya/Projects/little-steps/next.config.ts#L25-L37)) | **PARTIAL**: Report-Only (non-enforcing) uses `'unsafe-inline'`, `'wasm-unsafe-eval'` (Three.js/Next inline scripts), and `img-src ... https:` (arbitrary external `avatar_url`). Needs `report-uri`/`report-to` collector & Three.js runtime telemetry before switching to enforcing CSP. |

---

## 6.6 CORS & HTTP API Surface Audit

- **API Route Inventory:** Workspace contains **exactly one** Route Handler: [app/auth/callback/route.ts](file:///c:/Users/satya/Projects/little-steps/app/auth/callback/route.ts) (`GET` PKCE/OTP handler returning `Cache-Control: private, no-store`). All other state-changing endpoints use Next.js Server Actions (protected by Next.js built-in `Origin` vs `Host` CSRF verification).
- **Low-Impact Live CORS `OPTIONS` Probe (2026-12-24):**
  - `OPTIONS https://littlesteps-03.vercel.app/` with `Origin: https://evil.example` -> `204`, `access-control-allow-methods: OPTIONS, GET, HEAD`, `access-control-allow-origin: *` (Vercel static/SSR public HTML default; no wildcard credentialed `Access-Control-Allow-Credentials: true` returned).
  - `OPTIONS https://littlesteps-03.vercel.app/api/health` -> `204`, `x-matched-path: /404` (no open custom API endpoint).
- **Residual API Consideration:** Public Supabase `NEXT_PUBLIC_SUPABASE_URL` PostgREST/Storage endpoints intentionally accept browser requests authenticated via bearer/cookie JWTs; therefore PostgreSQL RLS + column privileges (`20261224020000`) are the sole authoritative API boundary and **must** be applied before launch.

---

## 6.7 Rate Limiting, WAF & Abuse Controls

- **Implemented Local Controls (`STATIC REVIEW PASS` + Unit Verified):**
  - Application rate limiter ([rate-limit-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit-core.ts)) covers auth actions, search, booking create/cancel, subscriptions, demo payments, reviews, provider mutations, and admin mutations.
  - Database trigger guard (`guard_payment_changes()` in `20261224020000`) caps demo payment attempts at `10/hr/user` at DB layer.
  - Production mode fails **closed** if Upstash Redis is unconfigured and `RATE_LIMIT_DEGRADED_MODE` is not `"allow"`.
- **Gaps & Blocked Items:**
  - **Vercel WAF / DDoS Edge Rules:** **BLOCKED** (Vercel Hobby/Pro Edge Firewall configuration unavailable for inspection).
  - **Upstash Redis Provisioning:** **BLOCKED** (paid/external credentials not yet configured in Vercel env).

---

## 6.8 GitHub & CI/CD Security Gates

- **Observed Workspace Finding (`FAIL` — High):**
  - `.github/workflows/` does **not** exist (`0` CI workflows).
  - `.github/dependabot.yml` does **not** exist.
  - No automated CI enforcement exists before merge/deploy for:
    - `tsc --noEmit`, `npm run lint`, `npm run build`;
    - Secret scanning (`gitleaks` / GitHub Push Protection audit);
    - SAST (`semgrep` / `CodeQL`);
    - Dependency scanning (`npm audit` / Dependabot alerts);
    - Dynamic staging baseline scan (`OWASP ZAP` against Preview URL);
    - GitHub branch protection / required signed commits / PR approvals (**BLOCKED** live GitHub repo settings check).

---

## 6.9 Supply-Chain & Dependency Integrity

- **Observed `npm` & Lockfile Verification (2026-12-24):**
  - **`npm audit --omit=dev`** (live registry check): **`found 0 vulnerabilities`** (**PASS**).
  - **`npm audit`** (full tree incl. devDeps, live registry check): **`found 0 vulnerabilities`** (**PASS**).
  - **`package-lock.json` Forensics (`lockfileVersion: 3`, `524` packages):**
    - `hasInstallScript: 0` (`0` preinstall/install/postinstall lifecycle hooks in locked dependency tree) (**PASS**);
    - `missingIntegrity: 0` (`100%` Subresource Integrity `integrity` hashes present) (**PASS**);
    - `nonNpm: 0` (`100%` resolved from `https://registry.npmjs.org/`) (**PASS**).
- **Gap:** Without CI lockfile verification (`npm ci`), Dependabot PRs, or Renovate pinning, dependency drift can occur silently between manual audits.
