#!/usr/bin/env node
/**
 * Little Steps — Comprehensive Automated Security & Privacy Synthetic Test Suite
 * Tests Workstreams 1, 2, 3, and Batch 1 regressions using strictly synthetic test inputs.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
import path from "node:path";

register(new URL("./alias-loader.mjs", import.meta.url));

const { sanitizeInternalRedirect, resolvePostAuthDestination } = await import(
  "../../lib/auth/redirects.ts"
);
const { resolveTrustedOrigin } = await import("../../lib/auth/trusted-origin.ts");
const {
  GENERIC_SIGNUP_VERIFICATION_MESSAGE,
  mapAuthErrorMessage,
  resolveDuplicateSignupOutcome,
} = await import("../../lib/auth/signup-response.ts");
const { validateSignupInput } = await import("../../lib/auth/validation.ts");
const { validateDocumentFile } = await import("../../lib/provider/validation.ts");
const { validateAvatarUrlStrict } = await import("../../lib/security/avatar-url.ts");
const { buildStructuredSecurityEvent, sanitizeSecurityMetadata } = await import(
  "../../lib/security/audit-log.ts"
);
const { evaluateSecurityAnomalies } = await import(
  "../../lib/security/anomaly-detection.ts"
);
const {
  detectMagicMime,
  inspectDocumentBinary,
  inspectPdfStructure,
  scanDocumentForMalware,
  stripJpegMetadata,
  stripPngMetadata,
} = await import("../../lib/security/file-validation.ts");
const { scanPublicTextForPii } = await import("../../lib/security/pii-detection.ts");
const { buildSanitizedAccountExport } = await import(
  "../../lib/security/privacy-export-core.ts"
);
const { CONSENT_LABELS, CURRENT_PRIVACY_POLICY_VERSION, isValidConsentType } =
  await import("../../lib/security/privacy-rights.ts");
const {
  createDevMemoryStore,
  createUpstashRestStore,
  evaluateRateLimit,
  resolveTrustedClientIp,
} = await import("../../lib/security/rate-limit-core.ts");
const { validateBackupConfig } = await import(
  "../../scripts/backup/backup-storage-sync.mjs"
);

function asciiBytes(str) {
  return new TextEncoder().encode(str);
}

async function runTests() {
  // 1. Consent recording & parental authority validation
  assert.equal(isValidConsentType("parental_guardian_authority"), true);
  assert.equal(isValidConsentType("arbitrary_tracking"), false);
  assert.ok(CONSENT_LABELS.parental_guardian_authority.purpose.includes("guardian"));
  assert.ok(CURRENT_PRIVACY_POLICY_VERSION.startsWith("2026-"));

  const missingGuardianParent = validateSignupInput({
    role: "parent",
    fullName: "Synthetic Parent",
    email: "synthetic-parent@example.test",
    password: "Password123",
    confirmPassword: "Password123",
    acceptTerms: "on",
    parentalAuthority: "",
  });
  assert.equal(missingGuardianParent.ok, false);
  assert.ok(missingGuardianParent.fieldErrors.parentalAuthority);

  const validParentSignup = validateSignupInput({
    role: "parent",
    fullName: "Synthetic Parent",
    email: "synthetic-parent@example.test",
    password: "Password123",
    confirmPassword: "Password123",
    acceptTerms: "on",
    parentalAuthority: "on",
  });
  assert.equal(validParentSignup.ok, true);
  assert.equal(validParentSignup.data.parentalAuthority, true);

  // Provider does not require parentalAuthority checkbox
  const validProviderSignup = validateSignupInput({
    role: "provider",
    fullName: "Synthetic Director",
    email: "synthetic-provider@example.test",
    password: "Password123",
    confirmPassword: "Password123",
    organizationName: "Little Oaks Test Academy",
    acceptTerms: "on",
  });
  assert.equal(validProviderSignup.ok, true);

  // 2. Account Data Export authorization, cross-user denial & field sanitization
  const exportPayload = buildSanitizedAccountExport({
    callerUserId: "parent-a-uuid",
    role: "parent",
    email: "parent-a@example.test",
    profile: { id: "parent-a-uuid", full_name: "Parent A", role: "parent" },
    children: [
      { id: "child-1", parent_id: "parent-a-uuid", first_name: "Aria", age_group: "toddler" },
      { id: "child-other", parent_id: "parent-b-uuid", first_name: "VictimChild", age_group: "infant" },
    ],
    bookings: [
      { id: "b-1", parent_id: "parent-a-uuid", child_id: "child-1", status: "requested" },
      { id: "b-other", parent_id: "parent-b-uuid", child_id: "child-other", status: "accepted" },
    ],
    payments: [
      {
        id: "pay-1",
        user_id: "parent-a-uuid",
        amount_cents: 2500,
        currency: "USD",
        payment_status: "successful",
        payment_mode: "demo",
        transaction_reference: "DEMO-12345678",
        paid_at: "2026-12-24T00:00:00Z",
        created_at: "2026-12-24T00:00:00Z",
        idempotency_key: "secret-idem-should-strip",
        failure_reason: "internal-error-should-strip",
      },
      {
        id: "pay-other",
        user_id: "parent-b-uuid",
        amount_cents: 9999,
        currency: "USD",
        payment_status: "successful",
        payment_mode: "demo",
        transaction_reference: "DEMO-99999999",
        paid_at: "2026-12-24T00:00:00Z",
        created_at: "2026-12-24T00:00:00Z",
      },
    ],
  });
  assert.equal(exportPayload.children.length, 1);
  assert.equal(exportPayload.children[0].id, "child-1");
  assert.equal(exportPayload.bookings.length, 1);
  assert.equal(exportPayload.payments.length, 1);
  assert.equal("idempotency_key" in exportPayload.payments[0], false);
  assert.equal("failure_reason" in exportPayload.payments[0], false);

  // 3. Magic-byte signature, spoofed file rejection, PDF script rejection & EXIF stripping
  const spoofedExeAsPdf = asciiBytes("MZ\x90\x00This is an executable pretending to be a PDF%%EOF");
  const spoofCheck = inspectDocumentBinary(spoofedExeAsPdf, "application/pdf");
  assert.equal(spoofCheck.ok, false);

  const validMinimalPdf = asciiBytes("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF");
  assert.equal(detectMagicMime(validMinimalPdf), "application/pdf");
  assert.equal(inspectPdfStructure(validMinimalPdf), null);
  assert.equal(inspectDocumentBinary(validMinimalPdf, "application/pdf").ok, true);

  const maliciousScriptPdf = asciiBytes(
    "%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF",
  );
  assert.equal(inspectDocumentBinary(maliciousScriptPdf, "application/pdf").ok, false);

  const jpegWithExif = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0xff, 0xd9,
  ]);
  const strippedJpg = stripJpegMetadata(jpegWithExif);
  assert.equal(strippedJpg.stripped, true);
  assert.equal(detectMagicMime(strippedJpg.cleanBytes), "image/jpeg");
  assert.ok(strippedJpg.cleanBytes.length < jpegWithExif.length);

  const pngWithExif = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, ...new Array(17).fill(0),
    0x00, 0x00, 0x00, 0x04, 0x65, 0x58, 0x49, 0x66, 0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 0,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const strippedPng = stripPngMetadata(pngWithExif);
  assert.equal(strippedPng.stripped, true);
  assert.equal(detectMagicMime(strippedPng.cleanBytes), "image/png");
  assert.ok(strippedPng.cleanBytes.length < pngWithExif.length);

  const fakeLargeFile = /** @type {File} */ ({
    name: "big.pdf",
    type: "application/pdf",
    size: 11 * 1024 * 1024,
  });
  assert.ok(validateDocumentFile(fakeLargeFile));

  const avResult = await scanDocumentForMalware(validMinimalPdf, "application/pdf");
  assert.equal(avResult.status, "scan_blocked_unconfigured");
  assert.equal(avResult.quarantined, true);

  // 4. Avatar URL allowlist & SSRF/SVG rejection
  assert.equal(validateAvatarUrlStrict("/avatars/parent-sun.png"), null);
  assert.equal(
    validateAvatarUrlStrict(
      "https://proj.supabase.co/storage/v1/object/public/avatars/u1/photo.webp",
      { supabaseUrl: "https://proj.supabase.co" },
    ),
    null,
  );
  assert.ok(validateAvatarUrlStrict("https://evil.example/tracker.png", { supabaseUrl: "https://proj.supabase.co" }));
  assert.ok(validateAvatarUrlStrict("/avatars/xss.svg"));
  assert.ok(validateAvatarUrlStrict("http://169.254.169.254/latest/meta-data/avatar.png", { supabaseUrl: "https://proj.supabase.co" }));
  assert.ok(validateAvatarUrlStrict("//evil.example/avatar.png"));

  // 5. Duplicate signup account enumeration neutralization
  const errDup = mapAuthErrorMessage("User already registered");
  const dupIdentity = resolveDuplicateSignupOutcome({ identitiesLength: 0 });
  assert.equal(errDup, GENERIC_SIGNUP_VERIFICATION_MESSAGE);
  assert.equal(dupIdentity?.status, "verification_sent");
  assert.equal(dupIdentity?.message, GENERIC_SIGNUP_VERIFICATION_MESSAGE);

  // 6. Security event redaction, signed URL audit safety & anomaly rules
  const scrubbedMeta = sanitizeSecurityMetadata({
    documentId: "doc-123",
    signedUrl: "https://proj.supabase.co/storage/v1/object/sign/provider-documents/a?token=supersecret",
    password: "do-not-leak-password",
    rawUrlLeak: "https://example.com/file?token=abc123",
    jwtLike: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.sig",
  });
  assert.equal(scrubbedMeta.documentId, "doc-123");
  assert.equal(scrubbedMeta.signedUrl, "[REDACTED]");
  assert.equal(scrubbedMeta.password, "[REDACTED]");
  assert.equal(scrubbedMeta.rawUrlLeak, "[REDACTED]");
  assert.equal(scrubbedMeta.jwtLike, "[REDACTED]");

  const eventObj = buildStructuredSecurityEvent({
    category: "signed_url_issued",
    outcome: "allow",
    actorId: "actor-secret-uuid",
    actorRole: "admin",
    metadata: { documentId: "doc-123", expirySeconds: 120 },
  });
  assert.equal(eventObj.actorHash?.length, 16);
  assert.notEqual(eventObj.actorHash, "actor-secret-uuid");

  const now = Date.now();
  const anomalies = evaluateSecurityAnomalies(
    [
      { category: "inactive_admin_blocked", timestampMs: now - 1000 },
      ...Array.from({ length: 5 }, (_, i) => ({
        category: /** @type {const} */ ("signed_url_denied"),
        timestampMs: now - i * 1000,
      })),
    ],
    now,
  );
  assert.equal(anomalies.length, 2);

  // 7. Distributed rate limiter (atomic Upstash Lua REST call, concurrent & IP spoofing, prod fail-closed)
  const ipSpoof = resolveTrustedClientIp((h) =>
    h.toLowerCase() === "x-forwarded-for"
      ? "1.2.3.4, 198.51.100.77"
      : null,
  );
  assert.equal(ipSpoof, "198.51.100.77");

  const prodFailClosed = await evaluateRateLimit({
    action: "login",
    identifier: "198.51.100.77",
    env: { NODE_ENV: "production" },
    redisStore: null,
    devStore: createDevMemoryStore(),
  });
  assert.equal(prodFailClosed.allowed, false);
  assert.equal(prodFailClosed.backend, "fail_closed");

  const origFetch = globalThis.fetch;
  let capturedLuaCall = null;
  globalThis.fetch = async (url, init) => {
    capturedLuaCall = { url: String(url), body: JSON.parse(String(init?.body)) };
    return new Response(JSON.stringify({ result: [1, 60] }), { status: 200 });
  };
  try {
    const upstash = createUpstashRestStore("https://upstash.example.test/", "tok-redacted");
    const luaRes = await upstash.increment("ls:rl:login:abc", 60);
    assert.equal(capturedLuaCall.body[0], "EVAL");
    assert.equal(luaRes.count, 1);
    assert.equal(luaRes.ttlSeconds, 60);
  } finally {
    globalThis.fetch = origFetch;
  }

  const mem = createDevMemoryStore();
  const burst = await Promise.all(
    Array.from({ length: 12 }, () =>
      evaluateRateLimit({ action: "login", identifier: "ip-burst", devStore: mem }),
    ),
  );
  assert.equal(burst.filter((r) => r.allowed).length, 10);
  assert.equal(burst.filter((r) => !r.allowed).length, 2);

  // 8. Backup script safety check
  assert.equal(validateBackupConfig({}).ready, false);

  // 9. Batch 1 regressions: host header validation, open-redirect & PII heuristics
  const trustedOriginOk = resolveTrustedOrigin({
    nodeEnv: "production",
    env: { APP_BASE_URL: "https://littlesteps-03.vercel.app" },
    forwardedHostHeader: "evil.attacker.com",
    hostHeader: "littlesteps-03.vercel.app",
  });
  assert.equal(trustedOriginOk, "https://littlesteps-03.vercel.app");

  assert.equal(sanitizeInternalRedirect("//evil.example"), null);
  assert.equal(resolvePostAuthDestination("parent", "/admin"), "/parent");

  assert.equal(
    scanPublicTextForPii("Call me at 555-234-5678 or email test@example.com").hasPotentialPii,
    true,
  );
  assert.equal(
    scanPublicTextForPii("Warm 24x7 toddler nursery with bilingual educators.").hasPotentialPii,
    false,
  );

  // 10. Verify proposed SQL files, workflows & legal pages exist cleanly
  const requiredFiles = [
    "app/privacy/page.tsx",
    "app/terms/page.tsx",
    "app/cookies/page.tsx",
    ".github/workflows/ci.yml",
    ".github/dependabot.yml",
    "supabase/proposed/20261224020000_public_catalog_privacy_and_views_consolidated.sql",
    "supabase/proposed/20261224030000_privacy_consent_audit_and_rights.sql",
    "supabase/proposed/20261224030000_privacy_consent_audit_and_rights_verify.sql",
  ];
  for (const rel of requiredFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing required file: ${rel}`);
  }

  console.log("ALL SYNTHETIC SECURITY & PRIVACY SUITE ASSERTIONS PASSED (10/10 groups).");
}

runTests().catch((err) => {
  console.error("SECURITY TEST FAILURE:", err);
  process.exit(1);
});
