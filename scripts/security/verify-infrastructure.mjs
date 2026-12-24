#!/usr/bin/env node
/**
 * Little Steps — Owner Pre/Post-Deployment Infrastructure Verification Script
 * Read-only, low-impact checks against a target deployment URL + local env template hygiene.
 *
 * Usage:
 *   node scripts/security/verify-infrastructure.mjs https://littlesteps-03.vercel.app
 */

import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

const targetArg = process.argv[2] || process.env.APP_BASE_URL || "https://littlesteps-03.vercel.app";

let parsedTarget;
try {
  parsedTarget = new URL(targetArg);
} catch {
  console.error("Invalid target URL:", targetArg);
  process.exit(1);
}

const REQUIRED_HEADERS = [
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
  "content-security-policy-report-only",
];

function checkHttpRedirect(hostname) {
  return new Promise((resolve) => {
    const req = http.request(
      { hostname, port: 80, path: "/", method: "HEAD", timeout: 8000 },
      (res) => {
        res.resume();
        resolve({
          status: res.statusCode,
          location: res.headers.location || null,
        });
      },
    );
    req.on("error", (err) => resolve({ error: err.message }));
    req.on("timeout", () => {
      req.destroy();
      resolve({ error: "timeout" });
    });
    req.end();
  });
}

function checkHttpsEndpoint(hostname, routePath) {
  return new Promise((resolve) => {
    const req = https.request(
      { hostname, port: 443, path: routePath, method: "HEAD", timeout: 8000 },
      (res) => {
        const tls = res.socket;
        const proto = tls?.getProtocol ? tls.getProtocol() : null;
        const cipher = tls?.getCipher ? tls.getCipher()?.name : null;
        const cert = tls?.getPeerCertificate ? tls.getPeerCertificate() : null;
        res.resume();
        resolve({
          status: res.statusCode,
          headers: res.headers,
          tlsProtocol: proto,
          tlsCipher: cipher,
          certSubject: cert?.subject?.CN || null,
          certValidTo: cert?.valid_to || null,
        });
      },
    );
    req.on("error", (err) => resolve({ error: err.message }));
    req.on("timeout", () => {
      req.destroy();
      resolve({ error: "timeout" });
    });
    req.end();
  });
}

function auditLocalEnvTemplate() {
  const envExamplePath = path.join(process.cwd(), ".env.example");
  const exists = fs.existsSync(envExamplePath);
  const content = exists ? fs.readFileSync(envExamplePath, "utf8") : "";
  const varNames = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^#\s*/, "").trim())
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => line.split("=")[0]);

  return {
    envExampleExists: exists,
    documentedVarNames: Array.from(new Set(varNames)),
  };
}

async function main() {
  console.log("=== Little Steps Infrastructure Security Probe ===");
  console.log("Target Host:", parsedTarget.hostname);

  const redirectRes = await checkHttpRedirect(parsedTarget.hostname);
  console.log("1. HTTP -> HTTPS Redirect Check:", JSON.stringify(redirectRes));

  const routes = ["/", "/login", "/privacy", "/parent/payments/checkout"];
  for (const r of routes) {
    const res = await checkHttpsEndpoint(parsedTarget.hostname, r);
    if (res.error) {
      console.log(`2. Route ${r}: ERROR (${res.error})`);
      continue;
    }
    const missing = REQUIRED_HEADERS.filter((h) => !res.headers[h]);
    console.log(
      `2. Route ${r}: HTTP ${res.status} | TLS=${res.tlsProtocol} (${res.tlsCipher}) | MissingHeaders=${
        missing.length === 0 ? "NONE" : missing.join(",")
      }`,
    );
  }

  const envCheck = auditLocalEnvTemplate();
  console.log("3. Env Variable Names Documented (no values read):", JSON.stringify(envCheck));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
