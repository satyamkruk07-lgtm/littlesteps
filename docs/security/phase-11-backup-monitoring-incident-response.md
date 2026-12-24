# Little Steps — Phase 11 (Batch 2, TEST 7)
## Backup, Monitoring, Logging & Incident Response Readiness

- **Assessment Scope:** Supabase PostgreSQL + Storage backup posture, application/database security logging, audit trail immutability, anomaly alerting, and incident response readiness.
- **Verification Constraint:** Remote Supabase Backup/PITR billing settings, Vercel Log Drains, and isolated restore testing are **BLOCKED** pending infrastructure console access and approval.

---

## 7.1 Database & Storage Backup Verification

| Asset | Expected Protection Mechanism | Observed Evidence | Status |
|---|---|---|---|
| **PostgreSQL Database (`bookings`, `payments`, `children`, `profiles`, `admin_users`)** | Automated daily snapshots + Point-in-Time Recovery (PITR) on paid Supabase tier, encrypted backups, cross-region replication | Local CLI migrations tracked in `supabase/migrations/` (schema only, no data). Actual Supabase project plan, daily snapshot schedule, PITR status, and backup encryption status require dashboard/API access. | **BLOCKED** |
| **Supabase Storage (`provider-documents` Private Bucket)** | Versioned/replicated object backup + restore capability (note: Supabase standard DB backups do **not** automatically restore Storage bucket object blobs without separate bucket replication/sync) | Private bucket (`public = false`) defined in SQL; no automated Storage object backup or cross-bucket sync pipeline exists in repository. | **FAIL / NOT CONFIGURED** (No automated Storage object backup script/pipeline in repo; live bucket replication **BLOCKED**) |
| **Schema & Proposed Migrations** | Git version control + immutable historical migrations | All applied migrations preserved in `supabase/migrations/`; consolidated Batch 1 fix staged in `supabase/proposed/`. | **PASS** (Schema-as-code in Git) |

---

## 7.2 Isolated Restore Testing Playbook *(Not Executed — Required Before Launch)*

> **Status: NOT TESTED / BLOCKED.** Do **not** restore over production. Execute only into a temporary isolated Supabase project or local ephemeral Docker container.

1. **Snapshot / Backup Selection:** Record target timestamp `(T0)` and capture synthetic row-count baseline (`children`, `bookings`, `availability_slots.booked_count`, `payments`, `provider_documents`).
2. **Isolated Target Restore:** Restore backup into an isolated staging Supabase project (`little-steps-restore-test`) or `supabase db reset` + `pg_restore` into local test DB.
3. **Migration & Function Parity Check:** Compare `supabase_migrations.schema_migrations` against repo `supabase/migrations/` and run `20261224020000_public_catalog_privacy_and_views_verify.sql` (SELECT-only).
4. **Data & Referential Integrity Check:** Verify booking capacity invariants (`SELECT count(*) FROM daycare_centers` where slot `booked_count` exceeds `capacity`, subscription overlap checks, `payments` idempotency indexes).
5. **Storage Object Reconciliation:** Compare `public.provider_documents.storage_path` rows against objects present in `storage.objects` / Storage bucket to quantify any orphan metadata or missing verification files (`Recovery Delta`).
6. **Clean Tear-Down:** Destroy temporary restore environment and log actual measured `RPO` and `RTO`.

---

## 7.3 Proposed RPO & RTO Targets

*(Proposed engineering targets requiring Supabase Pro + PITR confirmation and Storage backup automation before commitment)*

| Tier | Systems Included | Proposed RPO | Proposed RTO | Current Readiness |
|---|---|---|---|---|
| **Tier 1 (Critical Data & State)** | PostgreSQL (`auth.users`, `bookings`, `availability_slots`, `subscriptions`, `payments`, `children`) | `<= 15 minutes` (PITR WAL) | `<= 2 hours` | **BLOCKED** — requires verified Supabase PITR & tested restore drill |
| **Tier 2 (Verification Vault)** | Storage bucket `provider-documents` | `<= 24 hours` | `<= 4 hours` | **FAIL** — no automated Storage object backup job exists yet |
| **Tier 3 (Stateless App & Non-Critical Logs)** | Vercel Next.js deployment, notifications archive | `0` (Git-backed immutable deploy) | `<= 30 minutes` | **PARTIAL** — Vercel rollback fast, but preview/prod DB isolation unverified |

---

## 7.4 Security Logging & PII Redaction Audit

- **Inspected Application Logs (`console.*` search across entire codebase):**
  - [CampusCanvasStage.tsx](file:///c:/Users/satya/Projects/little-steps/components/CampusCanvasStage.tsx) (`lines 226, 311, 380, 387, 416`): Browser-only Three.js / WebGL tier diagnostic `console.info` / `console.warn` — zero PII or secrets.
  - [lib/email/admin-notifications.ts](file:///c:/Users/satya/Projects/little-steps/lib/email/admin-notifications.ts) (`lines 542, 554, 604, 616, 628`): Logs strictly `event`, deterministic `idempotencyKey`, and Resend delivery ID / HTTP status — **zero** recipient email addresses, names, document links, or `RESEND_API_KEY` values logged.
  - [lib/security/pii-detection.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/pii-detection.ts): Explicitly returns generic category flags (`email`, `phone`, etc.) without logging or echoing submitted text.
- **Logging Gaps (`FAIL` — High):**
  - **No Structured Security Event Logging:** Server Actions (`loginAction`, `signupAction`, `resetPasswordAction`, `createBookingAction`, `process_demo_payment`, `adminGetDocumentSignedUrlAction`) do not emit structured JSON security events (`event_type`, `actor_id_hash`, `outcome`, `ip_hash`, `request_id`) to a centralized log sink.
  - **No Centralized SIEM / Log Drain Configured in Repo:** Default Vercel runtime logs have short retention unless forwarded via Vercel Log Drains; Supabase Auth/Postgres logs are not drained to external immutable storage.

---

## 7.5 Audit Log Integrity & Retention

- **Strong Existing / Proposed Controls (`STATIC REVIEW PASS`):**
  - `public.booking_moderation_notes` (`20261221000000`): Isolated Admin-only audit notes.
  - `public.content_moderation_logs` (`20261224020000` unapplied): Explicitly documented as append-only (`REVOKE UPDATE, DELETE` / trigger-guarded history of Admin center description, caregiver bio, background verification, and review moderation actions).
  - `bookings.status_changed_by` & `status_changed_at` (`20261221000000`): Server-stamped actor attribution on state transitions.
- **Audit Log Gaps (`FAIL` — High):**
  - **Missing Read/Access Audit Trail on Sensitive Documents:** `adminGetDocumentSignedUrlAction` and `getProviderDocumentSignedUrlAction` generate `120s` signed URLs without recording a database audit row (`who viewed which documentId, when`)!
  - **Missing Admin Privilege Audit Trigger:** Changes to `public.admin_users` (`granted_by`, `is_active` toggle) are not automatically logged to an immutable security log table.
  - **No 180-Day WORM / NTP-Synced Log Retention:** Required for India CERT-In readiness (Section 7.8) and forensic investigation; currently absent.

---

## 7.6 Alerting & Anomaly Detection Gaps

Currently, the **only** automated operational notification channel is [lib/email/admin-notifications.ts](file:///c:/Users/satya/Projects/little-steps/lib/email/admin-notifications.ts) (provider application / document / center submission emails). There is **zero** automated alerting for:
1. Brute-force / credential-stuffing spikes or `rate_limit` blocks on `login`, `forgot_password`, `signup`;
2. Repeated `401` / `403` / `42501` authorization failures or suspected IDOR probing against PostgREST / RPCs;
3. Triggering the database `10/hr` demo-payment abuse ceiling (`guard_payment_changes()`);
4. Anomalous bulk `createSignedUrl` downloads by any Provider or Admin;
5. Changes to `public.admin_users` or CSP violation bursts (`Content-Security-Policy-Report-Only` lacks a `report-to` endpoint).

---

## 7.7 Eight-Scenario Incident Response Plan (IRP)

| # | Incident Scenario | Immediate Containment (< 30 min) | Eradication & Investigation | Recovery & Post-Incident |
|---|---|---|---|---|
| 1 | **Cross-Tenant IDOR / RLS Policy Bypass** | Disable affected feature/route or deploy emergency Vercel maintenance response; apply corrective RLS migration immediately after review | Query Postgres/PostgREST access logs for affected `auth.uid()` / table rows; determine exact exposed record set | Fix & verify RLS policy via `_verify.sql`, redeploy, run Breach Notification assessment (Sec 7.8) |
| 2 | **Caregiver Document Signed URL Leakage** | Document URLs auto-expire in `120s`; immediately rotate user session (`signOut` / revoke refresh tokens), suspend suspected account in DB, delete/re-upload leaked Storage object to new UUID path | Inspect Supabase Storage access logs & Vercel logs *(note gap: add DB access audit log for `createSignedUrl`)* | Issue new verification path, notify affected caregiver/provider & regulator if PII/gov-ID exposed |
| 3 | **Child / Parent PII Leak in Public Text or Logs** | Call Admin rejection/unpublish RPC or emergency `UPDATE` unpublishing review/bio/description; purge affected CDN/log caches if applicable | Trace `content_moderation_logs` / DB row history to confirm window of public exposure (`is_published` / CDN cache `Age`) | Harden `scanPublicTextForPii()` rules, re-train moderation workflow, notify affected family |
| 4 | **Admin Account Compromise** | Immediately set `admin_users.is_active = false` for compromised `user_id`, revoke Supabase Auth sessions, reset password & rotate MFA | Audit all rows modified by `user_id` (`admin_users`, `provider_profiles`, `booking_moderation_notes`, `content_moderation_logs`, `reviews`) | Roll back unauthorized approvals/moderation, re-enable only under verified TOTP MFA |
| 5 | **Booking Capacity Bypass or Payment RPC Abuse** | Verify `availability_slots` invariant & `guard_payment_changes()`; apply rate-limit/WAF IP block if external abuse | Inspect `bookings` and `payments` created inside attack window (`created_at`, `idempotency_key`, `user_id`) | Reconcile capacity counts inside transaction lock; verify no real financial impact (Demo Mode only) |
| 6 | **Supabase Key / Vercel Env / Resend Key Leak** | Rotate leaked `RESEND_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, Supabase DB password / JWT secret immediately in provider consoles; redeploy Vercel env | Scan git history (`gitleaks`), CI logs, and external usage dashboards (Resend/Upstash/Supabase API logs) | Purge leaked secrets from git history if ever committed (`git filter-repo`), enforce CI secret scanning |
| 7 | **Supply-Chain Compromised `npm` Package / CI Hijack** | Roll back Vercel deployment to last known good immutable build (`SHA`); pin/remove compromised package in `package-lock.json` | Audit `node_modules` / build artifacts & outbound network calls during affected builds | Enforce `npm ci`, CI `npm audit`, lockfile-only installs, and Dependabot alerts |
| 8 | **Database Corruption / Ransomware / Region Outage** | Freeze mutating Server Actions / maintenance mode; isolate corrupted database state | Determine corruption timestamp `(T0)` from WAL/logs | Restore verified backup to isolated project first (Sec 7.2), validate integrity, fail over cleanly |

---

## 7.8 Breach Notification Readiness

- **India CERT-In Directions (IT Act Sec. 70B):** Requires reporting specified cyber incidents (data breaches, unauthorized access, ransomware, safety-impacting incidents) **within 6 hours** of noticing/awareness, retaining ICT system logs securely within Indian jurisdiction for **180 days**, and synchronizing clocks with NIC/NPL NTP servers.
  - *Readiness Gap:* Vercel Edge (`bom1` observed) hosts edge execution in Mumbai, whereas Supabase project region, log-drain residency, NTP proof, and 180-day immutable log retention are **unverified / unconfigured**.
- **India DPDP Act 2023:** Requires Data Fiduciaries to report personal data breaches to the Data Protection Board of India and affected Data Principals (Parents/Caregivers) cleanly and without concealment; processing children's data elevates harm sensitivity.
- **EU GDPR (Articles 33 & 34):** Supervisory authority notification within **72 hours** of awareness unless unlikely to pose risk (Art. 33); direct plain-language communication to affected data subjects without undue delay on **high risk** (Art. 34, e.g., leaked child details or government IDs).
- **US FTC / COPPA & State Breach Laws:** Prompt notification obligations where unencrypted personal information of parents/minors under 13 is acquired without authorization.
- **Gap Summary:** An engineering IRP framework now exists above, **however** designated Legal/DPO/Security Officer 24×7 contacts, regulator filing templates, and centralized 180-day telemetry logs remain prerequisites before public launch.

---

## 7.9 Incident Tabletop Exercise Walkthrough: Caregiver Verification Document Signed URL Exposure

- **Scenario:** A Provider reports that a `120s` signed URL for a caregiver's uploaded `background_check` PDF (`provider-documents/<provider_uid>/<uuid>-bgcheck.pdf`) was accidentally pasted into a public forum or forwarded externally.
- **Minute 0–15 (Triage & Containment):**
  - Recognise that `createSignedUrl(path, 120)` automatically invalidates HTTP signature access after **120 seconds**; however, if downloaded within that 2-minute window, the PDF copy remains out of platform control.
  - Immediately confirm whether the link is still within `120s`; rotate/re-upload the caregiver document under a fresh random UUID (`prepareProviderDocumentUploadAction` replacement flow) and revoke/delete the exposed object key so old paths cannot be reused.
- **Minute 15–60 (Forensics — Current Platform Limitation Exposed):**
  - Query `provider_documents` for `document_id`, `provider_id`, `caregiver_id`, `verification_status`, and `updated_at`.
  - **Gap Surfaced by Tabletop:** Today Little Steps does **not** log an immutable DB row when `getProviderDocumentSignedUrlAction` or `adminGetDocumentSignedUrlAction` issues a signed URL, nor does it store a download-count alert in Postgres — making forensic confirmation of *who* generated the URL reliant solely on external Supabase Storage HTTP logs (**which should be remedied by adding a `document_access_logs` table**).
- **Hour 1–6 (Notification Assessment):**
  - Evaluate whether identity PII (government ID / background check details) was downloaded within the 120s window.
  - If confirmed or reasonably suspected to be accessed by unauthorized parties: prepare **CERT-In 6-hour incident notice** (if applicable in jurisdiction), **DPDP / GDPR Art. 33–34** assessment, and direct plain-language notice to the affected caregiver and daycare organization.
- **Action Items Produced:** (1) Log every `createSignedUrl` request (actor, role, timestamp, documentId) in DB; (2) enforce `60s` or `120s` download-audit alerting for bulk exports; (3) store signed-URL previews behind an authenticated response or short-lived non-cacheable stream if third-party sharing risk must be eliminated completely.
