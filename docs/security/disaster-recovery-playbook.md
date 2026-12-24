# Little Steps — Disaster Recovery & Isolated Restore Playbook

- **Critical Safety Rule:** **NEVER** restore directly over the live production database or overwrite existing backup snapshots. Always validate restoration inside a fresh, isolated staging Supabase project or local containerized Postgres instance first.
- **Current Status:** Procedures documented and verifier SQL prepared; live execution remains **BLOCKED** until owner provisions isolated recovery target and snapshot credentials.

---

## 1. Isolated Environment Setup

1. Create a fresh temporary Supabase staging project (`little-steps-dr-test`) or launch an isolated local `supabase start` container (`PostgreSQL 17`).
2. Confirm network isolation: verify `.env.local` or staging env points **exclusively** to the temporary staging URL/ref (`supabase/.temp/project-ref` must never point to prod during testing).
3. Record baseline incident/backup metadata: timestamp `T0`, SHA-256 hashes of `.dump` and `storage-manifest.json`, and last known applied migration version.

---

## 2. Database Restoration Procedure

1. Verify dump integrity before restore:
   - Check SHA-256 checksum in `backup-metadata.json` matches `little-steps-pg.dump`.
2. Execute restore into the **isolated target database**:
   ```powershell
   pg_restore --clean --if-exists --no-owner --no-acl --dbname="$env:STAGING_RESTORE_DB_URL" backups\postgres\<timestamp>\little-steps-pg.dump
   ```
3. Inspect migration table parity:
   - Query `supabase_migrations.schema_migrations` in restored DB against `scripts/backup/backup-schema-inventory.ps1` output.
   - Verify whether `20261224020000` and `20261224030000` are present.

---

## 3. Storage Restoration Procedure (`provider-documents`)

1. Ensure private bucket `provider-documents` exists in target environment with `public = false`, `file_size_limit = 10485760`, and MIME allowlist (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`).
2. Re-upload backed-up objects preserving exact `storage_path` (`<provider_uid>/<uuid>-<sanitized_name>`) from `storage-manifest.json` and verify SHA-256 matches `sha256` in manifest.
3. Reconcile `public.provider_documents` rows against `storage.objects`: confirm **zero** approved verification records lack a matching Storage object (`Recovery Delta = 0`).

---

## 4. Authentication & RLS Verification

1. Verify `auth.users` counts match `public.profiles` counts and confirm `public.admin_users` preserves active/inactive flags cleanly.
2. Execute read-only verification scripts in restored staging DB:
   - `supabase/proposed/20261224020000_public_catalog_privacy_and_views_verify.sql`
   - `supabase/proposed/20261224030000_privacy_consent_audit_and_rights_verify.sql`
3. Confirm anonymous (`anon`) PostgREST access works strictly on `public_*` views and fails closed (`0 rows` / permission denied) on `daycare_centers`, `caregivers`, `provider_profiles`, `children`, `payments`, and `provider-documents`.

---

## 5. Critical Workflow & Data Integrity Checks

Run synthetic SQL integrity verification queries against the restored DB:
- **Booking Capacity Invariant:** No slot has `booked_count > capacity` or `booked_count < 0`.
- **Demo Payment Invariant:** Every row in `public.payments` satisfies `payment_provider = 'demo'`, `payment_mode = 'demo'`, `transaction_reference ~ '^DEMO-'`.
- **Caregiver / Review Privacy:** Zero `public_caregivers` rows lack `bg_verified_by`; zero `public_reviews` rows lack `moderated_by`.
- **Signed URL Smoke Test (Synthetic Object Only):** Confirm owning Provider / Active Admin receives HTTP `200` within `120s` and HTTP `400`/`403` after expiry or cross-tenant request.

---

## 6. Recovery Sign-Off Record Template

| Field | Value to Record During Drill |
|---|---|
| Drill Date / Operator | `[YYYY-MM-DD / Operator Name]` |
| Measured RPO (Last Transaction Recovered vs `T0`) | `[e.g., 8 minutes]` |
| Measured RTO (Total Time to Verified Healthy Restore) | `[e.g., 42 minutes]` |
| DB Checksum & Verifier SQL Status | `[PASS / FAIL]` |
| Storage Object Reconciliation Count | `[X matched / 0 missing]` |
| Sign-off Decision | `[APPROVED / ACTION REQUIRED]` |
