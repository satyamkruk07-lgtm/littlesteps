# Little Steps — Phase 11 (Batch 2, TEST 8)
## Penetration Testing Assessment & Application Verification Report

- **Target:** Little Steps — Trusted 24×7 Childcare Platform (`c:\Users\satya\Projects\little-steps` + low-impact read-only edge inspection of `https://littlesteps-03.vercel.app`)
- **Methodology & Standards Scope:**
  - **OWASP ASVS 5.0.0** (Level 2 reference checks across Authentication, Session, Access Control, Data Protection, File Upload, Configuration)
  - **OWASP WSTG v4.2** (Web Security Testing Guide verification matrix)
  - **OWASP Top 10:2021 / API Security Top 10:2023** (Broken Object Level Authorization, Broken Authentication, Excessive Data Exposure, Unrestricted Resource Consumption)
  - **NIST CSF 2.0** (Govern, Identify, Protect, Detect, Respond, Recover mapping)
- **Strict Independence Statement:** **No independent external third-party penetration test has been performed.** This document records an internal white-box code/SQL security assessment, deterministic synthetic security tests, build/lint/supply-chain checks, and low-impact non-intrusive edge header/TLS/CORS checks. Active staging exploitation, multi-role live IDOR/race testing, and external scanner runs remain **BLOCKED** or **NOT TESTED** as explicitly marked below.

---

## 8.1 Automated Static & Supply-Chain Results (Observed 2026-12-24)

| Tool / Check | Execution Scope | Outcome | Notes |
|---|---|---|---|
| `npx --no-install tsc --noEmit` | Full TypeScript codebase | **PASS** | Exit code `0` |
| `npm run lint` | Full ESLint ruleset | **PASS** | Exit code `0` |
| `npm audit --omit=dev` & `npm audit` | Live npm registry advisory lookup | **PASS** | `found 0 vulnerabilities` across both production & full dependency trees |
| `package-lock.json` Supply-Chain Script Check | Lockfile v3 (`524` packages) | **PASS** | `0` install/lifecycle hooks, `0` missing SRI integrity hashes, `0` non-npm registry URLs |
| `test-batch1-security.mjs` | Host origin (`5` scenarios), redirect sanitization (`8` assertions), PII heuristics (`7` cases), rate-limiter (`6` properties) | **PASS** | Exit code `0` |
| `test-pii-synthetic.mjs` | Synthetic PII (`3` leak cases + `4` harmless descriptions) | **PASS** | Exit code `0` (`3/3` detections, `0` false positives) |
| **Gitleaks / Semgrep / CodeQL / OWASP ZAP** | External SAST / Secret History / DAST binaries | **NOT TESTED** | Not installed locally; no CI workflow configured |

---

## 8.2 Manual Security Verification & Pentest Checklist

| ID | Category (ASVS / WSTG) | Attack Surface / Control Checked | Outcome | Evidence & Blocker Notes |
|---|---|---|---|---|
| **PT-01** | Auth / Session | Cookie flags (`httpOnly`, `sameSite=lax`, `secure` in prod) & fail-closed SSR `getClaims()` | **STATIC REVIEW PASS** | Verified in [lib/supabase/proxy.ts](file:///c:/Users/satya/Projects/little-steps/lib/supabase/proxy.ts) & [features/auth/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts#L123-L130); live expiry/reuse test **BLOCKED** |
| **PT-02** | Auth / Account Enumeration | Duplicate email disclosure on signup vs password reset | **FAIL** *(Low/Medium)* | `forgotPasswordAction` returns generic message; `signupAction` via `mapAuthErrorMessage()` discloses `"An account with this email address already exists"` ([features/auth/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts#L74-L75)) |
| **PT-03** | Access Control / Horizontal & Vertical IDOR | `assertActionRole()`, RLS (`bookings`, `children`, `payments`, `provider_documents`), Admin `admin_users.is_active` | **STATIC REVIEW PASS** / **BLOCKED** live | Code/SQL strictly enforces role & ownership; multi-account live API probing **BLOCKED** |
| **PT-04** | API Top 10 / Excessive Data Exposure | PostgREST base-table column bypass (`daycare_centers.description`, `caregivers.bio`, `reviews.parent_id`) | **STATIC REVIEW PASS** / **BLOCKED** live | Closed in unapplied `20261224020000_public_catalog_privacy_and_views_consolidated.sql` + [lib/parent/queries.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/queries.ts); live PostgREST test **BLOCKED** until SQL applied |
| **PT-05** | Business Logic / Race Conditions | Last-slot double-booking & simultaneous same-key/cross-target demo payment races | **STATIC REVIEW PASS** / **BLOCKED** live | Advisory locks & row locks (`FOR UPDATE`) present in SQL; simultaneous multi-session race execution **BLOCKED** |
| **PT-06** | File Upload & Storage Privacy | Private bucket `provider-documents`, `120s` signed URLs, path prefix isolation vs MIME/AV validation | **FAIL** *(Medium/High)* | Bucket private & `120s` signed URLs verified; lacks server-side magic-byte check, malware scan, EXIF strip, and `createSignedUrl` audit logging |
| **PT-07** | Client & Transport Security | Live `littlesteps-03.vercel.app` HTTP->HTTPS `308` redirect, `TLSv1.3`, vs missing HTTP security headers | **FAIL** on live `64ad873` | Live `TLSv1.3` + `308` **PASS**; live `64ad873` lacks `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP*` (fixed locally in `next.config.ts`) |
| **PT-08** | Host Header / Open Redirect | `Host` / `X-Forwarded-Host` poisoning in auth email links (`FIND-04`) & `/auth/callback` `next` param | **PASS** locally / Pending deploy | Unit-verified (`5/5` origin, `8/8` redirect); live Vercel verification pending deploy |
| **PT-09** | Children's Privacy & Consent | Data minimization vs missing `/privacy`, `/terms`, Footer legal links, VPC & account erasure | **FAIL** *(High)* | Schema omits child DOB/medical/surname; lacks legal pages, verifiable parental consent, retention jobs, and self-service DSAR/erasure |
| **PT-10** | SSR / XSS / Injection Sinks | Search for `dangerouslySetInnerHTML`, `eval`, raw SQL concatenation, external `avatar_url` rendering | **STATIC REVIEW PASS** *(XSS clean; `avatar_url` privacy gap)* | Zero `dangerouslySetInnerHTML` / `eval` sinks found; `avatar_url` accepts arbitrary external `https:` hosts causing third-party IP leakage |

---

## 8.3 Consolidated Confirmed Findings & Risk Register (Batch 1 Dependencies + Batch 2 New)

| Finding ID | Severity | Source Batch | Confirmed Evidence | Current Remediation State |
|---|---|---|---|---|
| **B2-PRIV-01** | **High** | Batch 2 (`TEST 5.5`) | Zero `/privacy`, `/terms`, `/cookies` routes; zero legal links in [Footer.tsx](file:///c:/Users/satya/Projects/little-steps/components/layout/Footer.tsx); [SignupForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/auth/components/SignupForm.tsx#L320-L337) collects bare checkbox without VPC / age attestation or consent history | Open — required before public launch |
| **B2-PRIV-02** | **High** | Batch 2 (`TEST 5.4`, `5.8`) | No parent/provider self-service account deletion or data export in `settings`; `deleteChildAction` either blocks on monthly subscriptions or cascades historical audit/payment records | Open — replace hard delete with booking-safe anonymization + retention schedule |
| **B2-STOR-01** | **Medium/High** | Batch 2 (`TEST 5.6`) | `validateDocumentFile()` checks browser `File.type` + extension string only; no server-side magic-byte inspection, malware/AV scanning, EXIF stripping, or `createSignedUrl` access audit trail | Open — add byte/malware/audit controls |
| **B2-INFRA-01** | **High** | Batch 2 (`TEST 6.8`) | Zero `.github/workflows/` CI gates (`tsc`, `lint`, `audit`, `gitleaks`, `semgrep`, `codeql`) and zero `.github/dependabot.yml` | Open — add CI workflows & Dependabot |
| **B2-OBS-01** | **High** | Batch 2 (`TEST 7.4–7.8`) | No structured security log stream, no SIEM/180-day WORM log retention, no admin privilege/document-access audit table, no anomaly alerts | Open — configure Vercel Log Drain + DB security audit tables |
| **B2-BKP-01** | **High** | Batch 2 (`TEST 7.1–7.3`) | Supabase DB PITR unverified (`BLOCKED`), automated Storage bucket object backup absent in repo, zero restore drills executed | Open — verify PITR, automate Storage backup & run isolated restore drill |
| **B2-AUTH-01** | **Low/Medium** | Batch 2 (`TEST 8.2 / PT-02`) | `signupAction` error mapping exposes whether an email is already registered ([actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts#L74)) | Open — neutralize duplicate-email response or guide safely |
| **B2-PRIV-03** | **Medium** | Batch 2 (`TEST 5.3`, `PT-10`) | `profiles.avatar_url` accepts arbitrary external `https://` image URLs, revealing user IP/Referer to third-party servers when rendered | Open — restrict to curated presets or first-party/Supabase host |
| **B1-DEP-01..04** | **Critical / High** | Batch 1 Carryover | `20261224020000` SQL unapplied remotely; `next.config.ts` headers + `trusted-origin.ts` un-deployed (`64ad873`); `UPSTASH_REDIS_REST_*` unprovisioned | Staged locally (`phase-11-batch-1-final-remediation-report.md`); pending approval & deploy |

---

## 8.4 Retest & Launch-Gate Matrix

| Gate Category | Item | Owner Action Required | Verification Method |
|---|---|---|---|
| **Pre-Public Launch Mandatory** | Apply `20261224020000` SQL + Run Verify SQL | Operator SQL migration apply + run `_verify.sql` + moderate legacy records | Verify 0 violations & PostgREST anonymous/parent isolation |
| **Pre-Public Launch Mandatory** | Deploy Batch 1 Code + Upstash + `APP_BASE_URL` | Set Vercel env secrets & deploy `main` | Re-run live HTTP header probe, rate-limit `429` test & origin check |
| **Pre-Public Launch Mandatory** | Legal Pages, Parental Consent & Erasure | Publish `/privacy`, `/terms`, `/cookies`, VPC attestation & anonymization workflow | Legal counsel review + UI & DB lifecycle regression |
| **Pre-Public Launch Mandatory** | Logging, Monitoring & Tested Backup Restore | Enable Vercel/Supabase log drain, `document_access_logs`, PITR + Storage backup & isolated restore drill | Signed restore evidence log with measured RPO/RTO |
| **Pre-Public Launch Recommended** | Upload Malware/Magic-Byte Hardening + CI + External Pentest | Add CI workflows, neutralize signup enumeration, engage independent auditor (`phase-11-independent-security-review-brief.md`) | Independent final retest report showing 0 unresolved Critical/High issues |
