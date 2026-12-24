# Little Steps — Consolidated Owner Manual Verification Checklist

> **Execution Timing:** Execute this checklist sequentially **after** reviewing the security engineering changes locally and taking a fresh backup. Do **not** skip Section E (Isolated Restore) before unrestricted public launch.

---

## A. Supabase Manual Tasks

- [ ] **A1.** Review [20261224020000_public_catalog_privacy_and_views_consolidated.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql) and [20261224030000_privacy_consent_audit_and_rights.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224030000_privacy_consent_audit_and_rights.sql).
- [ ] **A2.** Capture a pre-migration DB snapshot/dump via Supabase Dashboard and/or [backup-postgres-safe.ps1](file:///c:/Users/satya/Projects/little-steps/scripts/backup/backup-postgres-safe.ps1).
- [ ] **A3.** Run both pre-deployment read-only verifiers (`20261224020000_*_verify.sql` & `20261224030000_*_verify.sql`) to establish baseline.
- [ ] **A4.** Promote approved migrations (`20261224020000` first, then `20261224030000`) to `supabase/migrations/` and run `supabase db push` (only if targeting approved project).
- [ ] **A5.** Re-run both `_verify.sql` scripts post-deployment and confirm 0 unexpected grants, `relrowsecurity = true`, empty `search_path`, and exact view column allowlists.
- [ ] **A6.** Moderate existing legacy centers/caregivers/reviews inside `/admin` so legitimate catalog items appear publicly on `public_*` views.
- [ ] **A7.** Verify anonymous (`anon` API key) PostgREST probes return `200` on `/rest/v1/public_*` views and `401`/`403`/permission-denied on `daycare_centers`, `caregivers`, `provider_profiles`, `user_consents`, `document_access_logs`, and `payments`.
- [ ] **A8.** Verify Supabase Auth settings in Dashboard: email confirmations ON, TOTP MFA enabled for Admin accounts, leaked-password protection checked, PostgreSQL SSL enforcement ON, and network restrictions reviewed.
- [ ] **A9.** Verify Storage bucket `provider-documents` remains `public = false` (`10 MB` cap, PDF/JPEG/PNG/WebP only).

---

## B. Vercel Manual Tasks

- [ ] **B1.** Confirm **Production vs Preview Isolation**: ensure Vercel Preview deployments do **not** point `NEXT_PUBLIC_SUPABASE_URL` at the real production database (create a separate Staging Supabase project for Preview + Security QA).
- [ ] **B2.** Configure required Vercel Environment Variables (never prefix server secrets with `NEXT_PUBLIC_`):
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `APP_BASE_URL` = exact canonical `https://...` production URL (`https://littlesteps-03.vercel.app` or custom domain)
  - `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL`
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` *(for distributed IP/auth rate limits)*
  - *(Optional when ready)* `MALWARE_SCANNER_WEBHOOK_URL`, `MALWARE_SCANNER_API_TOKEN`, `SECURITY_LOG_WEBHOOK_URL`, `SECURITY_LOG_WEBHOOK_TOKEN`
- [ ] **B3.** Complete owner placeholders in `/privacy` and `/terms` (`app/privacy/page.tsx`, `app/terms/page.tsx`) with real legal entity name, registered address, grievance officer email, and governing jurisdiction after legal review.
- [ ] **B4.** Deploy updated build to Staging / Production via approved Vercel workflow.
- [ ] **B5.** Run [verify-infrastructure.mjs](file:///c:/Users/satya/Projects/little-steps/scripts/security/verify-infrastructure.mjs) against deployed URL (`node scripts/security/verify-infrastructure.mjs https://littlesteps-03.vercel.app`) and confirm `MissingHeaders=NONE`, HTTP `308` redirect, and `TLSv1.3`.
- [ ] **B6.** Inspect browser DevTools Console on `/` (3D homepage), `/login`, `/parent/daycare`, `/provider/verification`, and `/admin`: verify zero unexpected CSP Report-Only violations before promoting CSP from `Report-Only` to enforcing.
- [ ] **B7.** Verify distributed rate limiter triggers `429` / rate-limit block on >10/min `/login` or >5/hr signup bursts with Upstash configured.

---

## C. Isolated Synthetic Test Account Provisioning *(Staging Only — Never Expose Credentials)*

Provision 6 isolated synthetic accounts using placeholder addresses (`@synthetic.littlesteps.test` or dedicated owner-controlled test mailboxes):

1. **Parent A** (`role='parent'`, verified email, active consent ledger, 1 synthetic child profile).
2. **Parent B** (`role='parent'`, verified email, 1 synthetic child profile — zero bookings at Parent A's targets).
3. **Provider A** (`role='provider'`, approved org, 1 published center, 1 available 1-slot capacity test window).
4. **Provider B** (`role='provider'`, separate org & center).
5. **Active Admin** (`admin_users.is_active = true`, TOTP MFA enabled).
6. **Inactive Admin** (`admin_users.is_active = false`, used exclusively to verify privilege revocation).

---

## D. Live Functional & Security Testing *(Using Staging Synthetic Accounts)*

- [ ] **D1. Auth & Enumeration:** Verify duplicate signup returns identical guidance as fresh signup (`GENERIC_SIGNUP_VERIFICATION_MESSAGE`), recovery tokens expire cleanly, and logout invalidates sessions across tabs.
- [ ] **D2. Parent IDOR & Export:** Log in as Parent A -> export own JSON (`/parent/settings`) -> verify zero Parent B data -> verify Parent A cannot query/edit/delete Parent B children, bookings, payments, or consents.
- [ ] **D3. Safe Child Removal / Anonymization:** Remove an unbooked child (verify hard delete) and a child with historical completed booking (verify anonymization to `'Removed Child'` while preserving payment/booking audit rows and blocking new bookings for that child).
- [ ] **D4. Provider Isolation & File Upload Hardening:** Attempt uploading an `.exe`/`.html` renamed to `.pdf` or a PDF containing `/JavaScript` in Provider A -> verify server rejects & removes object from Storage. Upload valid JPEG with EXIF -> verify `metadata_stripped = true` and `malware_scan_status = 'scan_blocked_unconfigured'` (or `'clean'` if AV hooked). Verify Provider B receives access denied requesting Provider A signed URL.
- [ ] **D5. Signed URL Expiry & Audit:** Generate `120s` signed URL as Admin -> wait `> 125s` -> confirm URL returns expired error -> inspect `public.document_access_logs` confirming row exists with zero raw signed URL stored.
- [ ] **D6. Admin Isolation:** Verify Inactive Admin (`is_active = false`) is denied `/admin` and receives `42501` on moderation RPCs.
- [ ] **D7. Booking & Payment Concurrency:** Simultaneously book last 1-capacity slot as Parent A & Parent B (exactly 1 succeeds); send concurrent identical `idempotency_key` demo payments (1 record created) and cross-target `idempotency_key` reuse (rejected).
- [ ] **D8. Content Moderation & PII Gates:** Submit synthetic PII text -> verify generic rejection; submit benign center description/caregiver bio/review -> confirm invisible on `public_*` views until Active Admin approves in `/admin`.

---

## E. Backup & Recovery Verification

- [ ] **E1.** Verify Supabase paid-plan PITR & snapshot encryption in Supabase Dashboard.
- [ ] **E2.** Configure scheduled encrypted backups using [backup-postgres-safe.ps1](file:///c:/Users/satya/Projects/little-steps/scripts/backup/backup-postgres-safe.ps1) and [backup-storage-sync.mjs](file:///c:/Users/satya/Projects/little-steps/scripts/backup/backup-storage-sync.mjs).
- [ ] **E3.** Execute full isolated Staging restore following [disaster-recovery-playbook.md](file:///c:/Users/satya/Projects/little-steps/docs/security/disaster-recovery-playbook.md).
- [ ] **E4.** Record measured RPO & RTO against proposed targets and sign off recovery integrity.

---

## F. External Verification Before Public Launch

- [ ] **F1.** Engage independent external security firm/pentester using [independent-penetration-testing-brief.md](file:///c:/Users/satya/Projects/little-steps/docs/security/independent-penetration-testing-brief.md).
- [ ] **F2.** Commission qualified legal/privacy review covering India DPDP Act 2023 (Sec. 9 Verifiable Parental Consent), CERT-In 6-hour/180-day obligations, EU GDPR, and US COPPA, and replace draft placeholders in `/privacy` and `/terms`.
- [ ] **F3.** Confirm 0 unresolved Critical/High issues on independent final retest report -> issue formal Public Launch Approval.
