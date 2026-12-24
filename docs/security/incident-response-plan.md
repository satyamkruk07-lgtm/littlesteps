# Little Steps — Security Incident Response Plan & Tabletop Exercise

- **Authority Distinction:** This document specifies **technical response procedures** executed by engineering/operations and **escalation checkpoints** where the platform Owner and qualified legal counsel must make regulatory/notification determinations (India CERT-In 6-hour cyber-incident rules, India DPDP Act 2023, GDPR Articles 33/34, US COPPA/state breach statutes).

---

## 1. Incident Classification & Severity

| Severity | Examples | Initial Triage Target |
|---|---|---|
| **SEV-1 (Critical)** | Suspected child/parent PII exposure, Admin account compromise, private `provider-documents` leak, RLS/IDOR bypass, production secret compromise | Immediate (`< 15 min`) |
| **SEV-2 (High)** | Sustained credential stuffing / payment ceiling abuse, malformed/malicious upload attempt bypassing client check, CI/supply-chain compromise | `< 30 min` |
| **SEV-3 (Medium/Low)** | Single rate-limit burst, CSP violation report, non-privileged scanning probe | `< 4 hours` |

---

## 2. Standard 8-Scenario Response Runbooks

For every scenario: **Never destroy logs**, **record correlation IDs**, and **never reproduce real user/child PII in incident tickets**.

### Scenario 1: Parent Account Compromise
1. **Detection:** Password reset anomalies, `auth_failed` spikes (`evaluateSecurityAnomalies()`), user report.
2. **Triage & Containment:** Invalidate all sessions via Supabase Auth Admin (`signOut` / user session revocation), trigger password reset, verify recent bookings/children edits and `privacy_requests`.
3. **Access Restriction & Evidence:** Export user's `security_event_logs` & `user_consents` by hashed actor/user ID; lock suspicious cancellation/booking abuse.
4. **Recovery & Notification:** Restore unauthorized cancelled bookings if capacity allows; owner notifies affected Parent cleanly after confirming scope.

### Scenario 2: Provider Account Compromise
1. **Detection:** Unusual `provider_mutation`, bulk `document_access_logs`, unapproved edits to center contact info or caregiver profiles.
2. **Triage & Containment:** Revoke Provider sessions, temporarily set `provider_profiles.verification_status = 'suspended'` (auto-unpublishes centers from public views).
3. **Evidence & Scope:** Inspect `document_access_logs` (`actor_id`, `document_id`, `created_at`) and `daycare_centers` / `caregivers` edits.
4. **Recovery & Notification:** Re-verify identity/documents cleanly, require password rotation, assess whether parent contact info (`get_booking_parent_contact`) or documents were accessed -> escalate to owner/legal.

### Scenario 3: Admin Account Compromise
1. **Detection:** `inactive_admin_blocked`, unexpected `content_moderation_logs`, `admin_users` changes, bulk `document_access_logs`.
2. **Triage & Containment:** Immediately run SQL setting `public.admin_users.is_active = false` for compromised `user_id` and revoke Supabase Auth sessions.
3. **Evidence & Scope:** Audit every `content_moderation_logs`, `booking_moderation_notes`, `provider_profiles.verified_by`, `caregivers.bg_verified_by`, `reviews.moderated_by`, and `document_access_logs` row touched since suspected compromise `T0`.
4. **Recovery & Notification:** Roll back unauthorized approvals/publishes, re-provision fresh TOTP-MFA-protected admin access, perform mandatory regulatory notification review.

### Scenario 4: Suspected Child-Data Exposure
1. **Detection:** Unexpected query return in `children`, `bookings`, public catalog views, logs, or parent report of seeing another family's data.
2. **Triage & Containment:** Immediately block affected page/feature or deploy maintenance gate; verify `20261224020000` / `20261224030000` RLS isolation; audit stdout/log drains to ensure zero PII printed.
3. **Scope & Recovery:** Confirm exact `children` / `bookings` rows potentially exposed; deploy patched RLS/code & run `_verify.sql`.
4. **Notifications:** Owner + legal counsel immediately evaluate **CERT-In 6-hour**, **DPDP Act**, **GDPR Art. 33/34 (72h / high-risk parent notice)**, and **COPPA** obligations.

### Scenario 5: Caregiver Verification Document Leakage
*(Detailed walkthrough in Section 3 Tabletop Exercise below.)*
1. **Containment:** Signed URLs auto-expire in `120s`; revoke actor session, replace/rotate object path (`UUID` rename + delete exposed Storage path).
2. **Forensics:** Query `public.document_access_logs` by `document_id` and inspect Supabase Storage logs.
3. **Assessment & Notification:** If government ID / background check downloaded by unauthorized party, initiate owner/legal breach notice protocol.

### Scenario 6: Database Permission / RLS Misconfiguration
1. **Detection:** Failed `_verify.sql` assertion, anonymous/cross-tenant REST access anomaly, `public_*` view exposure check failure.
2. **Containment:** Immediately revoke unintended table/function grants (`REVOKE ALL ... FROM PUBLIC, anon`) in approved SQL hotfix.
3. **Verification:** Re-run `20261224020000_*_verify.sql` and `20261224030000_*_verify.sql` before re-enabling traffic.

### Scenario 7: Production Secret Leakage (`RESEND_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, JWT Secret)
1. **Detection:** Gitleaks alert, unauthorized API quota spike, Vercel/Resend/Supabase anomaly.
2. **Containment:** Rotate compromised secret **immediately** in Vercel / Resend / Upstash / Supabase Dashboards (`SUPABASE_JWT_SECRET` rotation invalidates active sessions safely); redeploy.
3. **Evidence:** Audit API provider usage logs and inspect Git history (`gitleaks`); scrub leaked commits if ever committed.

### Scenario 8: Booking Capacity / Demo Payment Abuse
1. **Detection:** `payment_abuse_blocked`, `rate_limit_blocked`, `guard_payment_changes()` exceptions, anomalous slot reservations.
2. **Containment:** Confirm Upstash Redis IP limiter + Postgres `consume_authenticated_rate_limit()` enforcement; block abusive account/IP at Edge WAF if needed.
3. **Integrity Audit:** Check `availability_slots.booked_count` invariants and confirm zero financial settlement occurred (Demo Mode strictly enforced).

---

## 3. Synthetic Incident Tabletop Exercise: Private Caregiver Document URL Exposure

- **Synthetic Scenario:** During evaluation testing, a synthetic URL (`https://<proj>.supabase.co/storage/v1/object/sign/provider-documents/<synthetic_uid>/<uuid>-synthetic-bg.pdf?token=<REDACTED>`) for an unapproved caregiver `background_check` file is accidentally pasted into a shared chat screenshot.
- **Step 1 — Detection:** Team spots exposed URL screenshot and records correlation timestamp `T0`.
- **Step 2 — Audit Lookup:** Administrator runs read-only query against `public.document_access_logs` (`WHERE document_id = <target_uuid> ORDER BY created_at DESC`) identifying `actor_role`, `actor_id` hash, `correlation_id`, and `created_at` (`120s` window check).
- **Step 3 — URL Revocation & Object Rotation:**
  - Verify whether `now() > created_at + interval '120 seconds'` (signed token expired naturally).
  - Because someone may have fetched the PDF **within** the `120s` window, trigger replacement upload under a **new random UUID path** and remove the exposed Storage object (`supabase.storage.from('provider-documents').remove([old_path])`), ensuring future signed URLs point to a brand-new uncompromised path.
  - Revoke active session of the responsible user if unauthorized disclosure is suspected.
- **Step 4 — Bucket Permission Verification:** Confirm `provider-documents` remains `public = false` and `storage_provider_docs_select` allows only `(storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()`.
- **Step 5 — Exposure Assessment & Notification Prep:** Inspect Supabase Storage request logs (`T0 .. T0 + 120s`) to confirm whether external IPs fetched the signed object (`HTTP 200`). If downloaded externally, owner + legal evaluate CERT-In (6h) / DPDP / GDPR Art. 33–34 caregiver notification.
- **Step 6 — Retest:** Request old Storage path via new signed URL (must fail) and confirm `document_access_logs` cleanly recorded every lookup without storing any raw signed URL token.
