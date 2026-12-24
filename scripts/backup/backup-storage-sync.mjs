#!/usr/bin/env node
/**
 * Little Steps — Private Storage Object Backup Helper (`provider-documents`)
 * Preserves object keys, metadata, DB references (`provider_documents`), and SHA-256 manifest.
 *
 * Security & safety rules:
 * - Never hardcodes credentials; reads `NEXT_PUBLIC_SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` from runtime env only.
 * - Exits cleanly with BLOCKED status when operator service credentials are absent.
 * - Refuses to overwrite existing timestamped backup directories.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const BUCKET = "provider-documents";
const executeFlag = process.argv.includes("--execute");

function resolveDestDir(rootDir) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(rootDir, stamp);
  if (fs.existsSync(dir)) {
    throw new Error(`Refusing to overwrite existing directory: ${dir}`);
  }
  return dir;
}

export function validateBackupConfig(env = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    return {
      ready: false,
      reason: "BLOCKED: NEXT_PUBLIC_SUPABASE_URL and runtime SUPABASE_SERVICE_ROLE_KEY are required for Storage backup.",
    };
  }
  return { ready: true, url: url.replace(/\/+$/, ""), serviceKey };
}

async function runBackup() {
  if (!executeFlag) {
    console.log("DRY RUN: Pass --execute manually after setting NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    return;
  }

  const cfg = validateBackupConfig(process.env);
  if (!cfg.ready) {
    console.log(cfg.reason);
    process.exitCode = 0;
    return;
  }

  const headers = {
    apikey: cfg.serviceKey,
    Authorization: `Bearer ${cfg.serviceKey}`,
  };

  const docRowsRes = await fetch(
    `${cfg.url}/rest/v1/provider_documents?select=id,provider_id,center_id,caregiver_id,document_type,storage_bucket,storage_path,original_filename,mime_type,file_size_bytes,verification_status,created_at`,
    { headers },
  );

  if (!docRowsRes.ok) {
    throw new Error(`Metadata query failed with HTTP ${docRowsRes.status}`);
  }

  const rows = await docRowsRes.json();
  const outDir = resolveDestDir(path.join(process.cwd(), "backups", "storage"));
  fs.mkdirSync(outDir, { recursive: true });

  const manifest = [];
  for (const row of rows) {
    if (!row?.storage_path || row.storage_bucket !== BUCKET) continue;
    const objRes = await fetch(
      `${cfg.url}/storage/v1/object/${BUCKET}/${row.storage_path}`,
      { headers },
    );
    if (!objRes.ok) {
      manifest.push({ ...row, backupStatus: `missing_http_${objRes.status}` });
      continue;
    }

    const buf = Buffer.from(await objRes.arrayBuffer());
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const targetFile = path.join(outDir, "objects", row.storage_path);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, buf);
    manifest.push({ ...row, sha256, backupStatus: "backed_up" });
  }

  fs.writeFileSync(
    path.join(outDir, "storage-manifest.json"),
    JSON.stringify({ exportedAt: new Date().toISOString(), bucket: BUCKET, records: manifest }, null, 2),
  );
  console.log(`Backed up ${manifest.length} objects to ${outDir}`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("backup-storage-sync.mjs")) {
  runBackup().catch((err) => {
    console.error("Backup error:", err.message);
    process.exit(1);
  });
}
