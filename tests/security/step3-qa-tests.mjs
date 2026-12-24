#!/usr/bin/env node
/**
 * Little Steps — Step 3 Automated QA, Performance, Responsive & Accessibility Test Suite
 * Complements live headless Chromium checks without mutating remote Supabase or production data.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
let passed = 0;
const failures = [];

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failures.push({ name, error: err instanceof Error ? err.message : String(err) });
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

function collectFiles(dir, ext = ".tsx") {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  const results = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const p = path.join(full, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(path.relative(ROOT, p), ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(path.relative(ROOT, p));
    }
  }
  return results;
}

/* -------------------------------------------------------------------------- */
/* PART 3.1: Performance & Asset Architecture Checks                          */
/* -------------------------------------------------------------------------- */

test("P1.1 Root layout excludes Lenis/GSAP SmoothScrollProvider (homepage-scoped only)", () => {
  const layout = read("app/layout.tsx");
  const home = read("app/page.tsx");
  const footer = read("components/layout/Footer.tsx");
  assert.equal(layout.includes("SmoothScrollProvider"), false);
  assert.equal(home.includes("SmoothScrollProvider"), true);
  assert.equal(footer.includes("smooth-scroll-context"), true);
  assert.equal(footer.includes("SmoothScrollProvider"), false);
});

test("P1.2 Three.js 3D stage is dynamically imported client-side with SSR disabled", () => {
  const loader = read("components/experience/CampusStageLoader.tsx");
  assert.match(loader, /dynamic\(/);
  assert.match(loader, /ssr:\s*false/);
  assert.match(loader, /HeroVisualFallback/);
  assert.match(loader, /prefersReducedMotion/);
});

test("P1.3 next.config.ts enables AVIF/WebP image optimization and self geolocation", () => {
  const cfg = read("next.config.ts");
  assert.match(cfg, /image\/avif/);
  assert.match(cfg, /image\/webp/);
  assert.match(cfg, /geolocation=\(self\)/);
  assert.equal(cfg.includes("geolocation=()"), false);
});

test("P1.4 AuthFormSkeleton reserves height for signup and login to prevent CLS", () => {
  const skel = read("features/auth/components/AuthFormSkeleton.tsx");
  const signup = read("app/(auth)/signup/page.tsx");
  const login = read("app/(auth)/login/page.tsx");
  assert.match(skel, /min-h-\[540px\]/);
  assert.match(skel, /min-h-\[290px\]/);
  assert.match(signup, /variant="signup"/);
  assert.match(login, /variant="login"/);
});

test("P1.5 Adaptive quality profiles provide low-poly mobile GLB LODs", () => {
  const qcfg = read("lib/experience/quality-config.ts");
  assert.ok(qcfg.includes("daycare-campus-low.glb"));
  assert.ok(qcfg.includes("timber-playground-low.glb"));
  assert.ok(qcfg.includes("campus-vegetation-low.glb"));
  assert.ok(fs.existsSync(path.join(ROOT, "public/models/campus/daycare-campus-low.glb")));
  assert.ok(fs.existsSync(path.join(ROOT, "public/images/experience/campus-fallback.avif")));
});

/* -------------------------------------------------------------------------- */
/* PART 3.2: Responsive Design Structural Checks                              */
/* -------------------------------------------------------------------------- */

test("R2.1 All HTML data tables are wrapped inside overflow-x-auto containers", () => {
  const tsxFiles = [
    ...collectFiles("app"),
    ...collectFiles("components"),
    ...collectFiles("features"),
  ];
  let tableCount = 0;
  for (const rel of tsxFiles) {
    const src = read(rel);
    const lines = src.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("<table")) {
        tableCount += 1;
        const context = lines.slice(Math.max(0, i - 3), i + 1).join(" ");
        assert.match(
          context,
          /overflow-x-auto/,
          `Table at ${rel}:${i + 1} is missing overflow-x-auto wrapper`,
        );
      }
    }
  }
  assert.ok(tableCount >= 3, `Expected at least 3 data tables, found ${tableCount}`);
});

test("R2.2 All three dashboard shells prevent flex overflow and reserve mobile nav space", () => {
  const shells = [
    "components/parent/ParentDashboardLayout.tsx",
    "components/provider/ProviderDashboardLayout.tsx",
    "components/admin/AdminDashboardLayout.tsx",
  ];
  for (const rel of shells) {
    const src = read(rel);
    assert.ok(src.includes("overflow-x-clip"), `${rel} missing overflow-x-clip`);
    assert.ok(src.includes("min-w-0"), `${rel} missing min-w-0 on flex content column`);
    assert.ok(src.includes("pb-24"), `${rel} missing mobile bottom nav safe padding`);
  }
});

test("R2.3 Map component uses responsive height and tap-friendly pin minimum heights", () => {
  const map = read("features/parent/components/DaycareLocationMap.tsx");
  assert.ok(map.includes("h-[300px]") && map.includes("sm:h-[380px]"));
  assert.ok(map.includes("min-h-[34px]"));
});

/* -------------------------------------------------------------------------- */
/* PART 3.3: Accessibility & Cross-Role Workflow Invariants                   */
/* -------------------------------------------------------------------------- */

test("A3.1 ConfirmDialog and mobile drawers implement modal role, Escape, Tab trap, and focus restore", () => {
  const modalFiles = [
    "components/parent/ConfirmDialog.tsx",
    "components/parent/ParentMobileNavigation.tsx",
    "components/provider/ProviderMobileNavigation.tsx",
    "components/admin/AdminMobileNavigation.tsx",
  ];
  for (const rel of modalFiles) {
    const src = read(rel);
    assert.ok(src.includes('role="dialog"'), `${rel} missing role="dialog"`);
    assert.ok(src.includes('aria-modal="true"'), `${rel} missing aria-modal="true"`);
    assert.ok(src.includes('e.key === "Escape"'), `${rel} missing Escape handler`);
    assert.ok(src.includes('e.key === "Tab"'), `${rel} missing Tab focus trap`);
    assert.ok(src.includes(".focus()"), `${rel} missing focus management`);
  }
});

test("A3.2 Step 2 forms and filters have explicit htmlFor/id or aria-label associations", () => {
  const disputesFilter = read("app/admin/disputes/page.tsx");
  assert.ok(disputesFilter.includes('aria-label="Filter disputes by status"'));
  assert.ok(disputesFilter.includes('aria-label="Filter disputes by category"'));
  assert.ok(disputesFilter.includes('aria-label="Filter disputes by priority"'));

  const disputesMgr = read("features/disputes/components/DisputesManager.tsx");
  assert.ok(disputesMgr.includes("htmlFor={bookingFieldId}"));
  assert.ok(disputesMgr.includes("htmlFor={categoryFieldId}"));
  assert.ok(disputesMgr.includes("htmlFor={subjectFieldId}"));
  assert.ok(disputesMgr.includes("htmlFor={descFieldId}"));

  const detail = read("features/disputes/components/DisputeDetailPanel.tsx");
  assert.ok(detail.includes("htmlFor={replyFieldId}"));
  assert.ok(detail.includes("htmlFor={statusFieldId}"));
  assert.ok(detail.includes("htmlFor={priorityFieldId}"));
  assert.ok(detail.includes("htmlFor={summaryFieldId}"));

  const approvalCard = read("features/admin/components/AdminParentApprovalCard.tsx");
  assert.ok(approvalCard.includes("htmlFor={publicReasonId}"));
  assert.ok(approvalCard.includes("htmlFor={internalNotesId}"));

  const providerBooking = read("features/provider/components/ProviderBookingActions.tsx");
  assert.ok(providerBooking.includes("htmlFor={notesFieldId}"));
});

test("A3.3 Global CSS honors prefers-reduced-motion and every <img>/<Image> declares alt", () => {
  const css = read("app/globals.css");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

  const tsxFiles = [
    ...collectFiles("app"),
    ...collectFiles("components"),
    ...collectFiles("features"),
  ];
  for (const rel of tsxFiles) {
    const src = read(rel);
    const matches = src.matchAll(/<(Image|img)\b[\s\S]*?>/g);
    for (const m of matches) {
      assert.ok(/\balt=/.test(m[0]), `Missing alt attribute in ${rel}`);
    }
  }
});

test("W3.4 Cross-role workflow invariants: demo-only payments, no real gateways, email vs approval separation", () => {
  const pkg = JSON.parse(read("package.json"));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const forbidden of ["stripe", "@stripe/stripe-js", "razorpay", "@paypal/react-paypal-js"]) {
    assert.equal(forbidden in deps, false, `Real payment SDK ${forbidden} must not be installed`);
  }

  const fmt = read("lib/parent/format.ts");
  assert.ok(fmt.includes("DEMO PAYMENT — NO REAL MONEY WILL BE CHARGED."));
  assert.ok(fmt.includes("DEMO RECEIPT — NOT A REAL PAYMENT RECEIPT."));

  const sql = read("supabase/proposed/20261224040000_step2_marketplace_modules.sql");
  assert.ok(sql.includes("guard_approved_parent_operation"));
  assert.ok(sql.includes("is_internal_admin_note = false"));
  assert.ok(sql.includes("public_center_certifications"));
  assert.ok(sql.includes("pd.document_type NOT IN ('government_id', 'background_check')"));
});

test("W3.5 Core error, empty, and loading state components exist across dashboards", () => {
  const stateFiles = [
    "components/parent/EmptyState.tsx",
    "components/parent/ErrorState.tsx",
    "components/parent/LoadingState.tsx",
    "components/auth/ProtectedRouteSkeleton.tsx",
    "features/auth/components/AuthFormSkeleton.tsx",
  ];
  for (const rel of stateFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing state component: ${rel}`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failures.length} failed.`);
if (failures.length > 0) {
  process.exit(1);
}
