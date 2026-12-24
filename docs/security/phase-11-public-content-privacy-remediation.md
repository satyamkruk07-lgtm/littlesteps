# Little Steps — Phase 11 Security Remediation
## Public Free-Text Privacy & Publication Controls Report

- **Project:** Little Steps — Trusted 24×7 Childcare Platform
- **Branch:** `main`
- **Superseded Unapplied Proposals (Preserved Untouched):**
  - `supabase/proposed/20261224000000_public_discovery_rls_fix.sql` (+ `_verify.sql`)
  - `supabase/proposed/20261224014000_safe_public_catalog_views.sql` (+ `_verify.sql`)
  - `supabase/proposed/20261224015000_safe_public_catalog_views_v2.sql` (+ `_verify_v2.sql`)
- **Single Consolidated Candidate (Unapplied):**
  - `supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql`
  - `supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql`
- **Remote Database Status:** **NOT APPLIED** (zero remote SQL mutations, zero `supabase db push`, zero git commits/pushes)

---

## 1. Original Privacy Findings
Previous Phase 11 security review (`docs/security/phase-11-find01-final-review.md`) identified a **FAIL** on Check 5 (Public Free-Text Privacy) alongside FIND-01 Option A view requirements:
1. **`daycare_centers.description`:** Edits on a published center by an approved provider bypassed Admin re-review and went live immediately.
2. **`caregivers.bio` & Background Verification:** Caregivers (and their bios) could appear in public/discovery results before `is_background_checked = true` or recorded Admin approval (`bg_verified_by`), and `bio` edits lacked moderation separation.
3. **`reviews.comment`:** `reviews.is_published` defaulted to `true` (`guard_review_changes` set `NEW.is_published := true`), making unmoderated reviews immediately public without Admin sign-off or audit logging.
4. **No PII Screening:** Free-text inputs validated only character length (`<= 2000`, `<= 800`, `<= 1500`) with zero screening for email addresses, phone numbers, street addresses, or child-identifying details.

---

## 2. Schema and Workflow Audit
Audited `20261210000000_initial_schema.sql`, `20261211000000_security_audit_fixes.sql`, `lib/parent/queries.ts`, `lib/parent/validation.ts`, `features/parent/actions.ts`, `features/parent/components/ReviewsManager.tsx`, `lib/provider/validation.ts`, `features/provider/actions.ts`, `features/provider/queries.ts`, `features/provider/components/CenterForm.tsx`, `features/provider/components/CaregiversManager.tsx`, `features/admin/actions.ts`, `features/admin/queries.ts`, `app/admin/daycare-centres/[id]/page.tsx`, `app/admin/caregivers/page.tsx`, and `features/admin/components/AdminReviewsList.tsx`.

- Verified that companion-query graceful degradation must be used in SSR queries so `/parent/*`, `/provider/*`, and `/admin/*` continue rendering without `42703 column does not exist` errors even before `20261224020000` is applied.

---

## 3. Description Moderation Changes (`daycare_centers`)
- **Database Schema (`20261224020000`):**
  - Added `approved_description`, `description_moderation_status` (`pending | approved | rejected`), `description_moderated_by` (`REFERENCES public.admin_users(user_id)`), `description_moderated_at`, and `description_rejection_reason`.
  - Trigger `guard_daycare_center_publish()` forces `approved_description := NULL` on Provider insert, forbids Providers from modifying `approved_description` or moderation metadata (`SQLSTATE 42501`), and preserves `OLD.approved_description` intact when a Provider updates `description` while setting `description_moderation_status = 'pending'`.
- **Admin & Provider Workflows:**
  - Added `public.admin_moderate_center_description(p_center_id, p_decision, p_notes)` RPC (`SECURITY DEFINER`, `is_admin()` gated, row-locked `FOR UPDATE`, logged in `content_moderation_logs`).
  - Added `adminModerateCenterDescriptionAction` (`features/admin/actions.ts`) and [CenterDescriptionModerationCard.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/CenterDescriptionModerationCard.tsx) mounted on [app/admin/daycare-centres/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/admin/daycare-centres/%5Bid%5D/page.tsx).
  - Updated [CenterForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/provider/components/CenterForm.tsx) and `updateDaycareCenterAction` to display moderation status and privacy notices.
  - Parent discovery & detail ([lib/parent/queries.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/queries.ts)) and `public_daycare_centers` display `approved_description` only.

---

## 4. Caregiver Verification & Bio Moderation Changes (`caregivers`)
- **Database Schema (`20261224020000`):**
  - Added `bg_verified_by` (`REFERENCES public.admin_users(user_id)`), `bg_verified_at`, `approved_bio`, `bio_moderation_status`, `bio_moderated_by`, `bio_moderated_at`, and `bio_rejection_reason`.
  - Added constraint `chk_caregivers_bg_admin_proof` requiring non-null `bg_verified_by` and `bg_verified_at` whenever `is_background_checked = true`.
  - Trigger `guard_caregiver_changes()` locks all background-check and bio-moderation fields against non-Admin modification (`SQLSTATE 42501`) and preserves `OLD.approved_bio` when a Provider updates `bio` while queueing `bio_moderation_status = 'pending'`.
- **Admin & Parent Workflows:**
  - Added `public.admin_moderate_caregiver(p_caregiver_id, p_background_checked, p_bio_decision, p_is_active, p_notes)` RPC (`is_admin()` gated + audit logged).
  - Updated [CaregiverBgCheckToggle.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/CaregiverBgCheckToggle.tsx) and [app/admin/caregivers/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/admin/caregivers/page.tsx) to support Admin background verification + Approve/Reject Bio with optional notes.
  - Updated `discoverCaregivers`, `getCaregiverDetail`, and `getDaycareDetailData` in [lib/parent/queries.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/queries.ts) to enforce `is_background_checked = true` and project `approved_bio`.

---

## 5. Review Moderation Changes (`reviews`)
- **Database Schema (`20261224020000`):**
  - Changed `reviews.is_published` column `DEFAULT` to `false`.
  - Added `moderation_status` (`pending | approved | rejected | changes_requested`), `moderated_by` (`REFERENCES public.admin_users(user_id)`), `moderated_at`, and `moderation_notes`.
  - Added constraint `chk_reviews_publish_requires_admin` forcing `is_published = true` to require `moderation_status = 'approved'`, `moderated_by IS NOT NULL`, and `moderated_at IS NOT NULL`.
  - Trigger `guard_review_changes()` forces `is_published := false` and `moderation_status := 'pending'` on non-Admin insert, forbids Parents from setting `is_published = true` or altering moderation metadata (`42501`), and resets edited reviews back to `pending` / `is_published = false`.
  - Added append-only `public.content_moderation_logs` table (`is_admin()` RLS only, protected by `guard_content_moderation_log_changes()`).
- **Application Workflows:**
  - `createReviewAction` and `updateReviewAction` ([features/parent/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/parent/actions.ts)) explicitly write `is_published: false`.
  - Added `public.admin_moderate_review(p_review_id, p_decision, p_notes)` RPC, `adminModerateReviewAction` ([features/admin/actions.ts](file:///c:/Users/satya/Projects/little-steps/features/admin/actions.ts)), and updated [AdminReviewsList.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/AdminReviewsList.tsx) with **Approve & Publish**, **Request Changes**, and **Reject / Hide** controls plus notes.
  - Updated [ReviewsManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/ReviewsManager.tsx) to show moderation status badges, Admin change-request notes, and privacy guidance.

---

## 6. Server-Side PII Detection Design & Limitations
- **Module:** [lib/security/pii-detection.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/pii-detection.ts) (`scanPublicTextForPii`, `GENERIC_PUBLIC_TEXT_PII_ERROR`).
- **Integrated Validators:**
  - `validateDaycareCenterInput` (`description`) and `validateCaregiverInput` (`bio`) in [lib/provider/validation.ts](file:///c:/Users/satya/Projects/little-steps/lib/provider/validation.ts).
  - `validateReviewInput` (`comment`) in [lib/parent/validation.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/validation.ts).
- **Detects:** Emails, formatted/international phone numbers, street addresses & postal/pin-code phrases, `@social` handles / messaging app prompts, and explicit child full-name phrases (`My/Our son/daughter/child First Last`), DOBs, SSNs, passports, Aadhaar, or explicit diagnosis/medication phrases — while avoiding false positives on harmless text such as `"24/7"`, `"12-36 months"`, `"$25/hr"`, or `"nut-free / allergy-aware"`.
- **Privacy & Logging Discipline:** Never logs submitted text, matched substrings, or detected categories to `console.*` or error responses; returns a single generic privacy error message.
- **Explicit Limitation:** Regex/heuristic PII detection is **strictly a supplementary control** and does **not** guarantee complete PII detection (e.g., unstructured nicknames, unusual international formats, or obfuscated text). Mandatory Admin pre-publication moderation (`approved_description`, `approved_bio`, `is_published = false` by default) remains the primary control.

---

## 7. Public View Changes (`Option A` Preserved & Hardened)
All five views retain the exact column allowlists verified in the final review while sourcing only Admin-approved free text and verified caregivers:
- `public.public_daycare_centers`: projects `dc.approved_description AS description` (`WHERE dc.is_published = true AND pp.verification_status = 'approved'`).
- `public.public_caregivers`: projects `cg.approved_bio AS bio` (`WHERE cg.is_active = true AND cg.is_background_checked = true AND cg.bg_verified_by IS NOT NULL AND cg.bg_verified_at IS NOT NULL AND dc.is_published = true AND pp.verification_status = 'approved'`).
- `public.public_pricing_plans` & `public.public_availability_slots` (`has_availability` boolean only): preserved intact.
- `public.public_reviews`: `WHERE r.is_published = true AND r.moderation_status = 'approved' AND r.moderated_by IS NOT NULL AND r.moderated_at IS NOT NULL AND dc.is_published = true AND pp.verification_status = 'approved'`; omits `parent_id` and `booking_id`.

---

## 8. RLS, Authorization & Existing-Data Migration Strategy
- **RLS & Helper Grants:** Revokes `ALL` from `PUBLIC` and `anon` on `provider_profiles` and all 5 base tables, keeps base-table `SELECT` policies `TO authenticated` (with `caregivers_authenticated_select_policy` additionally requiring `is_background_checked = true AND bg_verified_by IS NOT NULL` for non-owners, and `reviews_authenticated_select_policy` requiring `moderation_status = 'approved' AND moderated_by IS NOT NULL` for non-owners), and revokes `PUBLIC`/`anon` `EXECUTE` from all 7 helper functions.
- **Moderation RPC Authorization:** `admin_moderate_center_description`, `admin_moderate_caregiver`, and `admin_moderate_review` check `v_uid IS NULL OR NOT public.is_admin()` (`admin_users.is_active = true`), rejecting inactive Admins, Parents, and Providers with `SQLSTATE 42501`.
- **Existing Data Migration Strategy (Non-Destructive):**
  - **Zero deletions or overwrites of submitted text:** Original `daycare_centers.description`, `caregivers.bio`, and `reviews.rating`/`reviews.comment` are preserved untouched.
  - Legacy unreviewed `daycare_centers` descriptions get `approved_description = NULL`, `description_moderation_status = 'pending'` (if non-empty) until Admin approval.
  - Legacy `caregivers` rows lacking `bg_verified_by`/`bg_verified_at` reset `is_background_checked = false`, `approved_bio = NULL`, `bio_moderation_status = 'pending'` (if non-empty) until Admin verification/approval.
  - Legacy `reviews` rows lacking `moderated_by` reset `is_published = false`, `moderation_status = 'pending'` until Admin approval.
  - **Temporary Visibility Impact:** Previously published descriptions, unattributed caregiver clearances, and unmoderated reviews will remain hidden from public discovery immediately after applying `20261224020000` until an active Admin performs a quick approval pass in `/admin`.

---

## 9. Proposed Consolidated Migration
- **Single Consolidated Migration (Supersedes v1/v2):** [supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql)
- Consolidates Option A safe public views (`security_barrier = true`), `provider_profiles` and 5-table `PUBLIC`/`anon` privilege revocations, restricted helper function revocations, exact column allowlists, Admin-approved `daycare_centers.approved_description`, Admin-verified `caregivers.bg_verified_by`/`approved_bio`, `reviews.is_published DEFAULT false` pre-moderation, and `content_moderation_logs` while leaving all prior proposals untouched.

---

## 10. Improved Read-Only Verifier
- **Read-Only Comprehensive Verifier:** [supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql)
- Verifies all 10 read-only checks against live catalog metadata: schema columns and constraints (`daycare_centers`, `caregivers`, `reviews`, `content_moderation_logs`), view `security_barrier`/`security_invoker`/owner attributes, exact view column allowlists, `PUBLIC` and `anon` zero privileges on base tables and `provider_profiles`, `anon` `SELECT`-only on views, helper function privilege restrictions, and active triggers/RLS policies.

---

## 11. Testing Results

### Synthetic PII Unit Tests (Executed Live via Node `--experimental-strip-types`)
- **Case 1 — Review / text containing synthetic email (`synthetic.parent@example.test`):** **PASS** (detected `email`, rejected with generic privacy error)
- **Case 2 — Review / text containing synthetic phone (`+1 (555) 019-2834`):** **PASS** (detected `phone`, rejected with generic privacy error)
- **Case 3 — Synthetic child-identifying detail (`Our son Ethan Synthetic ... DOB 04/12/2023`) & street address (`742 Evergreen Terrace Road`):** **PASS** (detected `child_identifying_info` and `street_address`)
- **Harmless Childcare Text Controls (4 normal descriptions/bios/reviews with `"24/7"`, `"12-36 months"`, `"$25/hr"`, `"nut-free / allergy-aware"`):** **PASS** (`0` false positives)

### Database / Role-Enforcement Test Cases (Cases 4–10)
- **Case 4 — Caregiver with pending background verification excluded from public/parent discovery:** **STATIC REVIEW PASS** (code + SQL) / **BLOCKED** live (consolidated migration unapplied & no live sessions)
- **Case 5 — Caregiver with Admin-approved background verification & approved bio visible publicly:** **STATIC REVIEW PASS** / **BLOCKED** live
- **Case 6 — Provider editing published caregiver bio keeps `approved_bio` intact while queueing `pending`:** **STATIC REVIEW PASS** / **BLOCKED** live
- **Case 7 — Provider editing published centre description keeps `approved_description` intact while queueing `pending`:** **STATIC REVIEW PASS** / **BLOCKED** live
- **Case 8 — Admin approving description update via `admin_moderate_center_description`:** **STATIC REVIEW PASS** / **BLOCKED** live
- **Case 9 — Parent attempting to self-publish review (`is_published = true`):** **STATIC REVIEW PASS** (`createReviewAction` forces `false`; `guard_review_changes` enforces `false` / raises `42501`) / **BLOCKED** live
- **Case 10 — Inactive Admin (`is_active = false`) attempting moderation:** **STATIC REVIEW PASS** (`public.is_admin()` checks `is_active = true` across RPCs, triggers, and RLS) / **BLOCKED** live

### TypeScript, ESLint & Production Build (Executed After Final Code Edit)
- `npx --no-install tsc --noEmit`: **PASS** (0 errors)
- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (`Next.js 16.5.1 (Turbopack)`, TypeScript + `66/66` static/partial routes generated)
- `git status --short`: Verified clean working tree expectations with zero commits, pushes, or modifications to applied historical migrations or prior proposed files.

---

## 12. Regression Risks
1. **Temporary Hiding of Legacy Content:** Applying `20261224020000` sets unreviewed legacy `approved_description`, `approved_bio`, unattributed `is_background_checked`, and `reviews.is_published` to pending/false until an Admin approves them in `/admin`.
2. **PII Regex Edge Cases:** While tuned against harmless patterns, unusually formatted free text containing numeric sequences matching phone heuristics could trigger a validation prompt asking the author to rephrase.

---

## 13. Remaining Blockers
1. Explicit user approval required to apply `supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql` (and NOT the superseded `20261224000000`, `20261224014000`, or `20261224015000` proposals).
2. Execution of `supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql` in Supabase SQL Editor + live authenticated tests for Cases 4–10 once applied.
