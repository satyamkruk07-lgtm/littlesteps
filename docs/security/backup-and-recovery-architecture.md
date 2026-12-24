# Little Steps — Backup & Recovery Architecture

- **Scope:** Supabase PostgreSQL database, Supabase Storage private bucket (`provider-documents`), schema migrations, and application runtime recovery.
- **Strict Honesty Note:** Remote Supabase project plan/dashboard settings have **not** been inspected (`BLOCKED` without owner console access), and no paid backup/SIEM tier has been purchased.

---

## 1. Component-by-Component Backup Status Matrix

| Component | Protection / Capability | Current Classification | Details & Dependencies |
|---|---|---|---|
| **Database Schema & Migrations (`supabase/migrations/*`, `supabase/proposed/*`)** | Git version control + [backup-schema-inventory.ps1](file:///c:/Users/satya/Projects/little-steps/scripts/backup/backup-schema-inventory.ps1) | **Implemented** | Immutable historical migrations tracked in Git with SHA-256 inventory manifest tooling |
| **Logical PostgreSQL Dump Helper ([backup-postgres-safe.ps1](file:///c:/Users/satya/Projects/little-steps/scripts/backup/backup-postgres-safe.ps1))** | Operator `pg_dump --format=custom` script writing SHA-256 metadata to timestamped non-overwriting folder | **Implemented (Script Ready — Manual Run Only)** | Reads `$env:SUPABASE_DB_URL` at runtime; requires manual `-ConfirmBackup` and off-site encryption before archival |
| **Supabase Daily Snapshots & PITR (WAL Continuous Archiving)** | Managed Supabase automated backups & Point-in-Time Recovery | **Requires Owner Configuration / Paid Plan Verification** | Supabase Free plans lack PITR and have short snapshot retention; Pro + PITR add-on must be verified by owner in Supabase Dashboard before launch |
| **Private Storage Objects (`provider-documents`)** | PostgreSQL dumps do **not** include Supabase Storage object blobs; requires separate object backup ([backup-storage-sync.mjs](file:///c:/Users/satya/Projects/little-steps/scripts/backup/backup-storage-sync.mjs)) | **Implemented (Script Ready — Activation BLOCKED)** | Preserves `provider_documents` DB rows + Storage binary blobs + SHA-256 manifest; activation requires owner `SUPABASE_SERVICE_ROLE_KEY` in a secure offline job |
| **Next.js Application Build & Routing** | GitHub commit history + Vercel immutable build artifacts | **Configured (Unverified Live Settings)** | Instant rollback via Vercel Deployment Dashboard; requires `APP_BASE_URL`, `UPSTASH_REDIS_REST_*` parity verification |
| **Backup Restore Verification** | Isolated staging DB + Storage restore drill | **Not Tested / BLOCKED** | Playbook prepared in [disaster-recovery-playbook.md](file:///c:/Users/satya/Projects/little-steps/docs/security/disaster-recovery-playbook.md); zero live restore drills executed yet |

---

## 2. Critical Storage & Encryption Requirements

1. **PostgreSQL != Storage Blobs:** Restoring PostgreSQL restores `public.provider_documents` metadata rows (`storage_path`, verification state), **not** the PDF/JPEG/PNG/WebP binaries inside bucket `provider-documents`. Both `backup-postgres-safe.ps1` and `backup-storage-sync.mjs` (or managed cloud bucket replication) must run on coordinated schedules.
2. **Encryption at Rest & Transit:** Backup jobs must transfer over TLS only, land in access-restricted encrypted storage (AES-256 / KMS), and **never** be committed to Git (`/backups/` is excluded via `.gitignore`).
3. **Zero Credential Persistence:** Backup scripts never store passwords or service-role keys on disk and refuse silent overwrites of existing backup timestamps.

---

## 3. Proposed Recovery Point & Recovery Time Targets (Pending Owner Approval & Testing)

> **Important:** These are *proposed engineering targets only*. They are **not achieved or verified** until Supabase Pro + PITR is enabled and the isolated restore drill passes cleanly.

| Criticality Tier | Covered Assets | Proposed RPO *(Max Data Loss)* | Proposed RTO *(Max Recovery Time)* | Preconditions to Claim Target |
|---|---|---|---|---|
| **Tier 1 — Core Marketplace & Financial Simulation** | `auth.users`, `profiles`, `children`, `daycare_centers`, `availability_slots`, `bookings`, `subscriptions`, `payments`, `user_consents`, `security_event_logs` | **`<= 15 minutes`** (requires Supabase PITR) *(or `24 hours` with daily snapshots only)* | **`<= 2 hours`** | Supabase PITR verified + clean isolated restore drill timing recorded |
| **Tier 2 — Private Verification Vault** | `provider-documents` Storage objects + `provider_documents` table | **`<= 24 hours`** | **`<= 4 hours`** | Scheduled execution of `backup-storage-sync.mjs` (or encrypted S3/GCS bucket replication) + reconciliation pass |
| **Tier 3 — Stateless Web Runtime** | Vercel Next.js App Router deployment | **`0` (Git-immutable)** | **`<= 30 minutes`** | Verified CI build + env parity checklist |
