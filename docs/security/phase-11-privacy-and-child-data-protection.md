# Little Steps — Phase 11 (Batch 2, TEST 5)
## Privacy & Children's Data Protection Assessment

- **Assessment Scope:** End-to-end lifecycle of Parent, Child, Caregiver, Provider, Moderation, Payment, Notification, and Storage data across Next.js 16 App Router code, PostgreSQL schema ([20261210000000_initial_schema.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261210000000_initial_schema.sql), [20261221000000_booking_workflow_refinements.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261221000000_booking_workflow_refinements.sql), [20261221100000_demo_payments.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261221100000_demo_payments.sql)), and unapplied Batch 1 consolidated SQL ([20261224020000_public_catalog_privacy_and_views_consolidated.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql)).
- **Status Classification Summary:** Static Code & Schema Audit Completed; Legal Notice / Consent / Erasure / Upload Hardening Gaps Documented; Live Multi-Tenant DB Verification **BLOCKED** pending isolated test environment.
- **Compliance Disclaimer:** Section 5.10 maps technical controls against statutory frameworks as an **engineering gap analysis** only and does **not** constitute qualified legal counsel or formal regulatory compliance certification.

---

## 5.1 Complete Personal Data Inventory

| Store / Table / Bucket | Subject Category | Exact Stored Fields / Attributes | Source / Entry Point | Storage & Encryption Posture |
|---|---|---|---|---|
| `auth.users` (Supabase Auth) | Parent, Provider, Admin | `email`, encrypted credential hash, auth tokens, `raw_user_meta_data` (`full_name`, `intended_role`, `organization_name`, `license_number`) | [SignupForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/auth/components/SignupForm.tsx), [actions.ts](file:///c:/Users/satya/Projects/little-steps/features/auth/actions.ts) | Supabase managed Auth DB; HTTPS/TLS in transit; encrypted at rest by Supabase PostgreSQL infrastructure |
| `public.profiles` | Parent, Provider, Admin | `id`, `role`, `full_name`, `phone`, `avatar_url`, `city`, timestamps | [handle_new_user()](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261210000000_initial_schema.sql#L608-L634), [updateParentProfileAction](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts#L95-L154) | PostgreSQL table with RLS (`owner` + `is_admin()`); Parent contact shielded from Providers except via `get_booking_parent_contact()` |
| `public.admin_users` | Platform Admin | `user_id`, `is_active`, `granted_by`, `notes`, timestamps | Manual operator provisioning | Allowlist isolated from client writes & public signup |
| `public.children` | Child (via Parent) | `id`, `parent_id`, `first_name` (`1–60` chars), `age_group` (`infant` / `toddler` / `preschool` / `school_age`), timestamps | [ChildrenManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/ChildrenManager.tsx), [createChildAction](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts#L156-L194) | RLS owner + Provider (strictly scoped to active/accepted/completed/requested booking context) + Admin; excludes DOB, last name, medical/allergy data, gov ID, and child photos |
| `public.provider_profiles` | Provider Business / Owner | `id`, `user_id`, `organization_name`, `bio`, `license_number`, `verification_status`, `verified_at`, `verified_by`, `rejection_reason` | [SignupForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/auth/components/SignupForm.tsx), Provider onboarding actions | Protected under RLS (`owner` + `is_admin()`); direct `anon`/`PUBLIC` privileges revoked in Batch 1 consolidated SQL |
| `public.daycare_centers` | Facility & Contact | `id`, `provider_id`, `name`, `slug`, `description`, `[proposed: approved_description, description_moderation_*]`, `address_line1`, `address_line2`, `city`, `state`, `postal_code`, `country`, `latitude`, `longitude`, `contact_phone`, `contact_email`, `is_24_7`, `min_age_months`, `max_age_months`, `total_capacity`, `is_published` | Provider center forms & [admin_moderate_center_description](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql) | Public sees 10 non-contact columns via `public_daycare_centers`; Parent with a booking receives `address_line1` strictly via `get_parent_booking_centers()` |
| `public.caregivers` | Caregiver Staff | `id`, `center_id`, `display_name`, `title`, `bio`, `[proposed: approved_bio, bio_moderation_*, bg_verification_*]`, `years_experience`, `certifications`, `languages`, `is_background_checked`, `is_active` | Provider caregiver manager & Admin moderation | Public view (`public_caregivers`) exposes 8 professional columns only after Admin background verification & bio approval (`20261224020000` pending remote apply) |
| `public.provider_documents` & Storage bucket `provider-documents` | Provider / Caregiver Verification Docs | `storage_path`, `original_filename`, `mime_type`, `file_size_bytes`, `document_type`, `verification_status`, `reviewed_by`, `reviewer_notes`, `expires_at`, binary PDF/image object | [DocumentUploadManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/provider/components/DocumentUploadManager.tsx), [prepareProviderDocumentUploadAction](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts#L271-L347) | Bucket `public = false`, `10 MB` cap, folder-prefixed by `auth.uid()`, accessed via `120s` signed URLs |
| `public.pricing_plans` & `public.availability_slots` | Operational Catalog | Plan fees/currency/age group (`pricing_plans`); schedule windows, `capacity`, `booked_count` (`availability_slots`) | Provider catalog actions | Batch 1 safe views hide raw `capacity`/`booked_count` behind boolean `has_availability` |
| `public.subscriptions` & `public.bookings` | Family Care Schedules | `parent_id`, `child_id`, `center_id`, window timestamps, pricing, `parent_notes` (`<= 300` chars), `provider_notes` (`<= 300` chars), `status_changed_by`, `post_completion_contact_authorized` | [createBookingAction](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts#L307-L370), DB RPCs | Parent, owning Provider (`owns_center`), and active Admin only |
| `public.booking_moderation_notes` | Admin Moderation | `id`, `booking_id`, `admin_user_id`, `note` | Admin booking moderation | Isolated from Parent & Provider via Admin-only RLS (`20261221000000`) |
| `public.reviews` | Parent Reviews | `id`, `booking_id`, `parent_id`, `center_id`, `rating`, `comment` (`<= 1500` chars), `is_published`, `[proposed: moderation_status, moderated_by, moderated_at, moderation_reason]` | Parent review form + Admin review actions | Public view (`public_reviews`) excludes `parent_id` & `booking_id` and requires Admin approval |
| `public.notifications` | User Alerts | `user_id`, `type`, `title`, `body`, `related_booking_id`, `related_center_id`, `is_read`, `read_at` | DB triggers (`notify_booking_events()`) | Owner + Admin RLS |
| `public.payments` | Demo Payment Ledger | `id`, `user_id`, `center_id`, `booking_id`, `subscription_id`, `amount_cents`, `currency`, `payment_provider='demo'`, `payment_mode='demo'`, `transaction_reference` (`DEMO-*`), `idempotency_key`, `failure_reason`, `paid_at` | `process_demo_payment()` RPC | Simulation-only (`DEMO`); `idempotency_key` & `failure_reason` excluded from RPC response and restricted via column privileges (`20261221100000`, `20261223225000`) |
| `public.content_moderation_logs` *(Proposed)* | Moderation Audit | Moderator ID, entity type/ID, action, note, sanitized metadata | Admin moderation RPCs (`20261224020000`) | Append-only Admin ledger (`20261224020000` unapplied) |
| `public.user_action_rate_limits` *(Proposed)* | Anti-Abuse Quota | `user_id`, `action`, `window_started_at`, `request_count` | `consume_authenticated_rate_limit()` (`20261224020000`) | Internal RLS disabled from direct authenticated reads/writes |

---

## 5.2 Data Classification

| Classification Tier | Examples in Little Steps | Required Protection Level |
|---|---|---|
| **Public** | `public_daycare_centers` (10 cols), `public_caregivers` (8 cols after Admin BG verification), `public_pricing_plans` (8 cols), `public_availability_slots` (6 cols incl. `has_availability`), `public_reviews` (5 cols, no `parent_id`/`booking_id`) | Public read-only via `security_barrier=true` views **only** after Admin verification/moderation |
| **Internal** | `user_action_rate_limits`, `content_moderation_logs`, `booking_moderation_notes`, `payments.idempotency_key`, `payments.failure_reason`, `admin_users` | Zero exposure to Parents/Providers/Anonymous; Admin or service-context only |
| **Confidential (Family / Provider Business PII)** | `profiles` (`full_name`, `phone`, `city`, `avatar_url`), `provider_profiles` (`license_number`), `daycare_centers` (`address_line1`, `contact_phone`, `contact_email`, `latitude`, `longitude`), `notifications`, `payments` | Strict RLS ownership, minimal projections (`get_parent_booking_centers()`, `get_booking_parent_contact()`, `get_provider_payment_summaries()`) |
| **Restricted — Children's Data** | `children` (`first_name`, `age_group`), child-linked `bookings`, `subscriptions`, `parent_notes` / `provider_notes` | Parent-owned; Provider sees only child-booking window/first_name/age_group during an active booking relationship; never published publicly |
| **Restricted — Verification & Identity Documents** | `provider_documents` & private `provider-documents` Storage objects (government IDs, background check clearances, childcare licenses, medical/first-aid/safety certificates) | Private bucket (`public=false`), `120s` signed URLs, owner + active Admin only |

---

## 5.3 Data Minimization & Purpose Limitation

- **Strong Intentional Minimization on `children`:** Schema DDL in [20261210000000_initial_schema.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261210000000_initial_schema.sql#L135-L143) stores **only** `first_name` and coarse `age_group` (`infant`, `toddler`, `preschool`, `school_age`), deliberately omitting child surname, date of birth, government IDs, immunization/allergy records, and child photos.
- **Contact & Address Disclosure Minimization:**
  - Providers cannot query `public.profiles` directly; `get_booking_parent_contact()` releases parent phone/name only after booking acceptance or explicit post-completion authorization.
  - Batch 1 consolidated SQL (`20261224020000`) ensures unbooked Parents cannot read `daycare_centers.address_line1`, `contact_phone`, `contact_email`, or coordinates (`get_parent_booking_centers()` exposes `address_line1` only for centers where the Parent holds a booking).
- **Minimization Gaps Identified:**
  1. **`profiles.avatar_url` External URL Tracking/Privacy Risk (Medium):** `validateAvatarUrl()` ([validation.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/validation.ts#L34-L48)) accepts arbitrary third-party `https://` URLs up to 500 chars and renders them via `<img>` in [ParentProfileForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/ParentProfileForm.tsx#L83), [ParentHeader.tsx](file:///c:/Users/satya/Projects/little-steps/components/parent/ParentHeader.tsx#L156), [ParentSidebar.tsx](file:///c:/Users/satya/Projects/little-steps/components/parent/ParentSidebar.tsx#L189), and [app/parent/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/page.tsx#L54). External hosts can log user IP addresses and Referer metadata (even if partially constrained by `Referrer-Policy: strict-origin-when-cross-origin` locally once deployed).
  2. **Booking Free-Text Notes Unscanned (`parent_notes`, `provider_notes`):** Although limited to `300` chars and not publicly viewable, neither `parent_notes` nor `provider_notes` passes through `scanPublicTextForPii()` or UI guidance warning parents not to enter sensitive child medical/allergy/ID text.

---

## 5.4 Child Data Lifecycle

1. **Creation (`createChildAction`):** Authenticated Parent submits `firstName` + `ageGroup` -> stored in `public.children` under `parent_id = auth.uid()`.
2. **Update (`updateChildAction`):** Restricted to `parent_id = auth.uid()`.
3. **Booking / Subscription Usage:** Referenced by `bookings.child_id` and `subscriptions.child_id`. Providers holding a booking at the center can read the linked child's `first_name` and `age_group`.
4. **Deletion (`deleteChildAction`):**
   - [deleteChildAction](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts#L256-L305) blocks deletion whenever open (`requested` or `accepted`) bookings exist.
   - If no open bookings exist, it executes a **hard `DELETE`** on `public.children`.
   - **Lifecycle Defect / Gap (Medium):** Because `bookings.child_id`, `subscriptions.child_id`, and `payments.booking_id` / `payments.subscription_id` carry `ON DELETE CASCADE` while `bookings.subscription_id` carries `ON DELETE RESTRICT` ([20261210000000_initial_schema.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261210000000_initial_schema.sql#L298)), removing a child profile either **(a)** fails with an opaque constraint error when completed/cancelled monthly bookings reference a subscription, or **(b)** hard-cascades and permanently destroys completed booking/payment/review history instead of cleanly anonymizing `children.first_name` while preserving non-PII financial/operational audit records.

---

## 5.5 Parental Consent & Legal Notices

- **Missing Dedicated Legal Pages (`FAIL` — High):** No `/privacy`, `/terms`, or `/cookies` App Router pages exist anywhere under `app/`.
- **Missing Footer Legal Navigation (`FAIL`):** [Footer.tsx](file:///c:/Users/satya/Projects/little-steps/components/layout/Footer.tsx) links only to homepage sections, `/login`, `/signup`, `/signup?role=provider`, and `/forgot-password`, with zero Privacy Policy, Terms of Service, or Cookie Policy links.
- **Insufficient Signup Consent Mechanics (`FAIL` — High):** [SignupForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/auth/components/SignupForm.tsx#L320-L337) presents a single `acceptTerms` checkbox (`"I accept the Little Steps platform terms and privacy-first child data guidelines."`) with:
  - No clickable links to full legal terms or privacy notices;
  - No versioned consent timestamp/record stored in the database;
  - No explicit verifiable parental authority attestation / adult age verification workflow prior to adding child profiles;
  - No self-service consent withdrawal or account deletion workflow in [app/parent/settings/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/settings/page.tsx).
- **Cookie & Ephemeral Storage Disclosure:** Supabase SSR auth cookies and `ls_session_ephemeral` (`httpOnly: true`, `sameSite: "lax"`, `secure: NODE_ENV === "production"`, `path: "/"`) are strictly essential auth/session cookies (zero ad/analytics trackers observed in codebase), yet no concise cookie/storage transparency notice is surfaced to users.

---

## 5.6 Storage & Uploaded Document Privacy

- **Controls Verified (`STATIC REVIEW PASS`):**
  - Private bucket `provider-documents` configured with `public = false`, `file_size_limit = 10485760` (`10 MB`), and allowlisted MIME types (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`) ([20261210000000_initial_schema.sql](file:///c:/Users/satya/Projects/little-steps/supabase/migrations/20261210000000_initial_schema.sql#L2610-L2667)).
  - Path ownership isolated to `<auth.uid()>/<uuid>-<sanitized_filename>` enforced by both [prepareProviderDocumentUploadAction](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts#L345-L347) and PostgreSQL RLS `storage.foldername(name)[1] = auth.uid()::text`.
  - Previews use short-lived **`120s`** signed URLs via [getProviderDocumentSignedUrlAction](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts#L563-L565) and [adminGetDocumentSignedUrlAction](file:///c:/Users/satya/Projects/little-steps/features/admin/actions.ts#L163-L165) (paths resolved strictly server-side from DB).
  - Deleting pending/rejected records runs best-effort Storage removal (`supabase.storage.from(...).remove(...)`) ([actions.ts](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts#L622-L623)).
- **Storage Gaps Identified (`FAIL` / Needs Hardening):**
  1. **No Server-Side Binary Magic-Byte Verification (Medium):** `validateDocumentFile()` ([validation.ts](file:///c:/Users/satya/Projects/little-steps/lib/provider/validation.ts#L42-L59)) trusts client-supplied `File.type` and extension matching (`mime_type` + extension string), and Supabase client uploads straight from browser (`createClient().storage.from(...).upload(...)`) without inspecting PDF/PNG/JPEG/WebP binary magic headers.
  2. **No Malware / AV Scanning (High before Public Launch):** Uploaded PDFs/images containing active PDF JavaScript/embedded payloads or malware can be opened directly in Admin/Provider browser tabs via signed URLs.
  3. **No EXIF / Metadata Stripping (Low/Medium):** Uploaded JPEG/PNG/WebP images retain camera GPS coordinates, timestamps, and device EXIF metadata unless stripped before storage or delivery.
  4. **Potential Orphan Storage Objects (Low):** Because upload occurs client-side before `finalizeProviderDocumentRecordAction`, an aborted upload or validation failure after `.upload()` leaves an unreferenced object in `provider-documents` until cleaned manually.

---

## 5.7 Free-Text PII & Unsafe Input Controls

- **Public Catalog Text (`daycare_centers.description`, `caregivers.bio`, `reviews.comment`):**
  - **Batch 1 Controls (`STATIC REVIEW PASS` + Synthetic Suite `0/4` False Positives, `3/3` Detections):** [pii-detection.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/pii-detection.ts) inspects candidate inputs for email addresses, phones, street/home addresses, social handles/messaging phrases, and child-identifying / sensitive family phrases (`scanPublicTextForPii()`), returning generic validation errors without logging raw text.
  - **Database Enforcement (`20261224020000` unapplied remotely):** Public views read strictly `approved_description` and `approved_bio` (requiring Admin moderation), `reviews.is_published` defaults to `false` with Admin approval required, and authenticated Parents have zero direct base-table `SELECT` on `daycare_centers` or `caregivers`.
- **Residual Free-Text Risks:**
  - `scanPublicTextForPii()` is explicitly documented as supplementary regex heuristics and cannot detect arbitrary standalone first+last names or colloquial disclosures without Admin human review.
  - `bookings.parent_notes`, `bookings.provider_notes`, and `provider_profiles.bio` do not currently pass through `scanPublicTextForPii()` warnings.

---

## 5.8 Data Retention, Erasure & Anonymization

- **Current Gaps (`FAIL` — High):**
  - **No Account Deletion / Anonymization Flow:** Neither Parent nor Provider settings ([app/parent/settings/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/settings/page.tsx)) provide self-service account closure, data export (DSAR), or consent withdrawal mechanisms.
  - **No Automated Retention Schedules:** PostgreSQL migrations contain zero scheduled TTL cleanup (`pg_cron` or edge worker) for:
    - Expired `user_action_rate_limits` windows;
    - Old `notifications` records;
    - Failed/cancelled `payments` records;
    - Expired/rejected `provider_documents` files & metadata;
    - Historical completed/cancelled `bookings` beyond statutory retention.
  - **Cascading Delete Conflict on Children:** Documented in Section 5.4 above (`deleteChildAction` either blocks on booking-linked subscriptions or hard-deletes audit records).

---

## 5.9 Policy vs Implementation Consistency Check

- **Internal Design Promises Checked Against Implementation:**
  1. *"Minimized child records: strictly excludes medical records, allergies, medications, immunization data, exact DOB, government IDs, and child photos"* (`initial_schema.sql`) -> **CONSISTENT** in DB constraints and `ChildrenManager.tsx` UI.
  2. *"Parent contact privacy: providers cannot read public.profiles directly"* -> **CONSISTENT** in RLS + `get_booking_parent_contact()`.
  3. *"I accept the Little Steps platform terms and privacy-first child data guidelines"* (`SignupForm.tsx`) -> **INCONSISTENT / GAP**: referenced terms & privacy policy pages do not exist in the codebase (`app/privacy`, `app/terms`, Footer).
  4. *"Demo payment simulation only"* -> **CONSISTENT**: zero real financial/card/UPI/banking PII collected anywhere in forms or database tables.

---

## 5.10 Compliance Readiness Mapping (DPDP Act 2023 / GDPR / COPPA)

> *Non-legal engineering technical gap matrix. Formal compliance requires qualified legal counsel review and policy publication.*

| Statutory Principle | Framework Reference | Current Little Steps Technical Posture | Gap & Required Pre-Launch Action |
|---|---|---|---|
| **Verifiable Parental Consent (VPC)** | India DPDP Act 2023 Sec. 9 & DPDP Rules *(age `<18`, DigiLocker/token/reliable adult verification, no behavioral tracking/ads on children)*; GDPR Art. 8 *(`<16` or member-state `13–15`)*; US COPPA *(`<13` direct notice + FTC-approved VPC)* | Self-asserted checkbox on `SignupForm.tsx`; zero child tracking/advertising present in app (no ad SDKs/analytics); minimal child fields | **GAP:** Missing verifiable adult/guardian identity check, missing direct parental privacy notice & consent ledger, missing `/privacy` & `/terms` pages |
| **Data Minimization & Purpose Limitation** | DPDP Act Sec. 4–6; GDPR Art. 5(1)(b)–(c); COPPA §312.7 | Strong schema minimization on `children` (only `first_name`, `age_group`); shielded parent contact; proposed safe public views | **GAP:** Apply Batch 1 SQL `20261224020000`, restrict/proxy `avatar_url`, add PII guidance on booking notes |
| **Rights of Erasure, Withdrawal & Access** | DPDP Act Sec. 12–13; GDPR Art. 15–17; COPPA parent review/delete right | `deleteChildAction` handles unbooked children only; zero account deletion, export, or consent withdrawal UI | **GAP:** Build self-service DSAR export, consent withdrawal, and booking-safe anonymization/erasure RPCs |
| **Retention Limitation** | DPDP Act Sec. 8(7); GDPR Art. 5(1)(e); COPPA §312.10 | No automated retention/purge schedules in DB or cron | **GAP:** Define jurisdiction-approved retention periods and implement automated cleanup jobs |
| **Breach Notification & Technical Safeguards** | CERT-In 6-hr IT Act Sec. 70B & 180-day log rule *(India)*; GDPR Art. 33 *(72h DPA)* & Art. 34 *(Data Subject)* | Short-lived 120s doc URLs, HTTPS/TLS, minimal PII logging in `admin-notifications.ts` | **GAP:** Missing centralized 180-day audit log sink, NTP clock sync documentation, malware scanning on uploads, and formal breach notification runbook contacts |
