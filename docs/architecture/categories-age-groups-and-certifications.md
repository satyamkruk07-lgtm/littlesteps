# Module 5 & Module 6: Dynamic Categories, Age Groups & Safety Certification Verification

## Module 5 — Dynamic Service Categories & Age Groups

### Database & Governance Model
- **Admin-Managed Catalog Tables:**
  - `public.service_categories` (`slug`, `name`, `description`, `is_active`, `display_order`) seeded with Daycare, Crèche, Babysitting, Night Care, and Emergency Care.
  - `public.age_groups` (`slug`, `name`, `min_age_months`, `max_age_months`, `is_active`, `display_order`) with trigger `guard_age_group_ranges()` preventing overlapping month intervals among active age groups (`[min_age_months, max_age_months]`).
  - Junction tables `public.center_service_categories` and `public.center_age_groups` allow verified Providers to assign approved active categories/age groups to their centres under ownership RLS.
- **Public Companion Views & Pre-Migration Compatibility:**
  - Safe views `public_service_categories`, `public_age_groups`, `public_center_categories`, and `public_center_age_groups` only expose active taxonomy rows mapped to published & approved centres.
  - Until migration `20261224040000` is applied, [queries.ts](file:///c:/Users/satya/Projects/little-steps/features/taxonomy/queries.ts) gracefully returns `DEFAULT_FALLBACK_CATEGORIES` and `DEFAULT_FALLBACK_AGE_GROUPS`.
- **Dashboards Wired:**
  - Admin taxonomy console at [/admin/categories](file:///c:/Users/satya/Projects/little-steps/app/admin/categories/page.tsx) via [AdminTaxonomyManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/taxonomy/components/AdminTaxonomyManager.tsx).
  - Provider centre tagging inside [/provider/daycare-centres/[id]](file:///c:/Users/satya/Projects/little-steps/app/provider/daycare-centres/[id]/page.tsx) via [ProviderCenterTaxonomyCard.tsx](file:///c:/Users/satya/Projects/little-steps/features/taxonomy/components/ProviderCenterTaxonomyCard.tsx).
  - Parent discovery dropdowns & card category chips in [DaycareFilters.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareFilters.tsx), [DaycareCard.tsx](file:///c:/Users/satya/Projects/little-steps/components/parent/DaycareCard.tsx), and [page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/page.tsx).

---

## Module 6 — Safety Certification Verification

### Security & Trust Guarantees
- **Server-Side Binary Inspection & Private Storage:** Every uploaded file passes through existing magic-byte inspection (`inspectDocumentBinary`), EXIF/metadata removal on images, pluggable malware scan (`scanDocumentForMalware`), and storage under the private `provider-documents` bucket (accessed solely via short-lived 120-second audited signed URLs).
- **Certification Metadata:** `provider_documents` gains optional structured fields (`certification_category`, `document_number`, `issuing_authority`, `issued_at`, `certification_status`) plus append-only `document_verification_logs` audit history.
- **Zero Self-Approval:** Providers cannot set `certification_status` to `verified` or tamper with `reviewed_by`. Only active Admins executing `public.admin_review_certification(p_document_id, p_new_cert_status, p_notes, p_expires_at)` can verify certifications, request resubmission (`resubmission_required`), reject, or mark them `expired`.
- **Strict Public Safe View (`public_center_certifications`):**
  - Exposes ONLY `id`, `center_id`, `certification_category`, `issuing_authority`, `verified_at`, and `expires_at`.
  - Requires `certification_status = 'verified'`, `verification_status = 'approved'`, `reviewed_by IS NOT NULL`, `dc.is_published = true`, `pp.verification_status = 'approved'`, non-expired (`expires_at IS NULL OR expires_at > CURRENT_DATE`), and explicitly **excludes** `government_id` and `background_check` documents as well as `document_number` and `storage_path`.
- **Expiry Helpers & UI:** [certification.ts](file:///c:/Users/satya/Projects/little-steps/lib/provider/certification.ts), [DocumentUploadManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/provider/components/DocumentUploadManager.tsx), [DocumentModerationList.tsx](file:///c:/Users/satya/Projects/little-steps/features/admin/components/DocumentModerationList.tsx), [documents/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/admin/documents/page.tsx), and verified safety summary cards on [daycare/[id]/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/[id]/page.tsx).
