#!/usr/bin/env node
/**
 * Little Steps — Step 2 Functional Modules Synthetic Test Suite (Modules 1–7)
 * Tests core validation, privacy masking, filtering, approval gating, disputes,
 * dynamic taxonomy, safety certification expiry/visibility rules, and KPI math.
 * Strictly uses synthetic test fixtures (zero real user/child PII or remote mutations).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
import path from "node:path";

register(new URL("./alias-loader.mjs", import.meta.url));

const {
  calculateHaversineKm,
  isValidLatitude,
  isValidLongitude,
  isValidRadiusKm,
  maskNeighborhoodCoordinate,
  resolveLocationQuery,
} = await import("../../lib/location/geo.ts");

const { filterAndSortDiscoveryCenters } = await import(
  "../../lib/parent/discovery-filter-core.ts"
);

const {
  evaluateParentApprovalGate,
  isValidParentApprovalStatus,
} = await import("../../lib/auth/parent-approval.ts");

const {
  canTransitionDisputeStatus,
  validateCreateDisputeInput,
  validateDisputeMessageInput,
} = await import("../../lib/disputes/validation.ts");

const {
  DEFAULT_FALLBACK_AGE_GROUPS,
  hasActiveAgeGroupOverlap,
  validateAgeGroupInput,
  validateServiceCategoryInput,
} = await import("../../lib/taxonomy/validation.ts");

const {
  isCertificationExpired,
  isCertificationExpiringSoon,
  isPubliclyVerifiableCertification,
} = await import("../../lib/provider/certification.ts");

const {
  computeConversionRatePercent,
  computeSubscriptionAdoptionPercent,
  computeUtilizationPercent,
  formatAdminKpiCsv,
} = await import("../../lib/admin/analytics-core.ts");

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failures.push({ name, error: err instanceof Error ? err.message : String(err) });
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

/* -------------------------------------------------------------------------- */
/* MODULE 1: Maps & Location Search                                           */
/* -------------------------------------------------------------------------- */

await test("M1.1 Haversine calculation & symmetry accuracy", () => {
  const zero = calculateHaversineKm(12.9716, 77.5946, 12.9716, 77.5946);
  assert.equal(zero, 0);

  // Bengaluru Indiranagar (~12.9784, 77.6408) -> Koramangala (~12.9352, 77.6245) ~ 5.1 km
  const km = calculateHaversineKm(12.9784, 77.6408, 12.9352, 77.6245);
  assert.ok(km > 4.5 && km < 6.0, `Expected ~5.1 km, got ${km}`);

  // Delhi to Mumbai ~ 1150 km (outside max radius)
  const farKm = calculateHaversineKm(28.6139, 77.209, 19.076, 72.8777);
  assert.ok(farKm > 1100 && farKm < 1200, `Expected ~1150 km, got ${farKm}`);
});

await test("M1.2 Coordinate masking preserves neighborhood (~1.1 km) without exact street GPS", () => {
  const maskedLat = maskNeighborhoodCoordinate(12.978432);
  const maskedLng = maskNeighborhoodCoordinate(77.640819);
  assert.equal(maskedLat, 12.98);
  assert.equal(maskedLng, 77.64);
  assert.equal(maskNeighborhoodCoordinate(null), null);
  assert.equal(isValidLatitude(91), false);
  assert.equal(isValidLongitude(181), false);
  assert.equal(isValidRadiusKm(5), true);
  assert.equal(isValidRadiusKm(500), false);
  assert.equal(isValidRadiusKm(0), false);
});

await test("M1.3 Manual city/locality/postal resolution rejects invalid or unknown queries cleanly", () => {
  const blr = resolveLocationQuery("Indiranagar");
  assert.equal(blr?.label, "Bengaluru");
  const postal = resolveLocationQuery("560038");
  assert.equal(postal?.label, "Bengaluru");
  const coord = resolveLocationQuery("19.08, 72.88");
  assert.equal(coord?.lat, 19.08);
  const invalidCoord = resolveLocationQuery("95.0, 200.0");
  assert.equal(invalidCoord, null);
  const unknown = resolveLocationQuery("UnknownVillageXYZ");
  assert.equal(unknown, null);
});

/* -------------------------------------------------------------------------- */
/* MODULE 2: Day / Night / Emergency Service Filters                          */
/* -------------------------------------------------------------------------- */

const syntheticCenters = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Sunny Day Hub",
    slug: "sunny-day-hub",
    description: "Day care facility",
    city: "Bengaluru",
    state: "KA",
    country: "IN",
    is_24_7: false,
    offers_day_care: true,
    offers_night_care: false,
    offers_emergency_care: false,
    min_age_months: 6,
    max_age_months: 60,
    min_price_cents: 45000,
    min_price_currency: "INR",
    min_price_unit: "hourly",
    avg_rating: 4.8,
    review_count: 14,
    upcoming_open_slots: 3,
    approximate_km: 3.2,
    categories: [{ slug: "daycare", name: "Daycare" }],
    age_group_slugs: ["infant", "toddler"],
    open_slot_windows: [
      { starts_at: "2027-03-15T09:00:00Z", ends_at: "2027-03-15T12:00:00Z" },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Moonlight 24x7 Care",
    slug: "moonlight-24x7",
    description: "Day and night shifts",
    city: "Bengaluru",
    state: "KA",
    country: "IN",
    is_24_7: true,
    offers_day_care: true,
    offers_night_care: true,
    offers_emergency_care: false,
    min_age_months: 12,
    max_age_months: 72,
    min_price_cents: 65000,
    min_price_currency: "INR",
    min_price_unit: "hourly",
    avg_rating: 4.9,
    review_count: 20,
    upcoming_open_slots: 2,
    approximate_km: 8.4,
    categories: [
      { slug: "daycare", name: "Daycare" },
      { slug: "night-care", name: "Night Care" },
    ],
    age_group_slugs: ["toddler", "preschool"],
    open_slot_windows: [
      { starts_at: "2027-03-15T22:00:00Z", ends_at: "2027-03-16T05:00:00Z" },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    name: "Rapid Guardian Emergency Hub",
    slug: "rapid-guardian",
    description: "Emergency standby care",
    city: "Mumbai",
    state: "MH",
    country: "IN",
    is_24_7: true,
    offers_day_care: true,
    offers_night_care: true,
    offers_emergency_care: true,
    min_age_months: 0,
    max_age_months: 144,
    min_price_cents: 80000,
    min_price_currency: "INR",
    min_price_unit: "hourly",
    avg_rating: 4.7,
    review_count: 6,
    upcoming_open_slots: 1,
    approximate_km: 1.5,
    categories: [{ slug: "emergency-care", name: "Emergency Care" }],
    age_group_slugs: ["infant", "toddler", "preschool", "school_age", "after_school"],
    open_slot_windows: [
      { starts_at: "2027-03-16T14:00:00Z", ends_at: "2027-03-16T18:00:00Z" },
    ],
  },
];

await test("M2.1 Night & Emergency filters separate 24x7 centers from explicit emergency opt-in", () => {
  // Moonlight is 24x7 + night care, but offers_emergency_care = false
  const emergencyOnly = filterAndSortDiscoveryCenters(syntheticCenters, {
    emergencyCare: true,
  });
  assert.equal(emergencyOnly.length, 1);
  assert.equal(emergencyOnly[0].id, "00000000-0000-4000-8000-000000000003");

  const nightOnly = filterAndSortDiscoveryCenters(syntheticCenters, {
    nightCare: true,
  });
  assert.equal(nightOnly.length, 2);
});

await test("M2.2 Combined date + timeWindow + category + distance sort filters intersect accurately", () => {
  const overnightBlr = filterAndSortDiscoveryCenters(syntheticCenters, {
    city: "Bengaluru",
    availableDate: "2027-03-15",
    timeWindow: "overnight",
    categorySlug: "night-care",
  });
  assert.equal(overnightBlr.length, 1);
  assert.equal(overnightBlr[0].name, "Moonlight 24x7 Care");

  const sortedByDistance = filterAndSortDiscoveryCenters(syntheticCenters, {
    sort: "distance_asc",
  });
  assert.deepEqual(
    sortedByDistance.map((c) => c.approximate_km),
    [1.5, 3.2, 8.4],
  );
});

/* -------------------------------------------------------------------------- */
/* MODULE 3: Parent Account Approval Workflow                                 */
/* -------------------------------------------------------------------------- */

await test("M3.1 Parent approval gate blocks pending/rejected/suspended parents from protected actions", () => {
  assert.equal(isValidParentApprovalStatus("approved"), true);
  assert.equal(isValidParentApprovalStatus("unknown"), false);

  const pendingGate = evaluateParentApprovalGate({
    role: "parent",
    parent_approval_status: "pending",
    parent_rejection_reason: null,
  });
  assert.equal(pendingGate.allowed, false);
  assert.equal(pendingGate.status, "pending");

  const rejectedGate = evaluateParentApprovalGate({
    role: "parent",
    parent_approval_status: "rejected",
    parent_rejection_reason: "Synthetic test incomplete profile",
  });
  assert.equal(rejectedGate.allowed, false);
  assert.ok(rejectedGate.reason?.includes("Synthetic test incomplete profile"));

  const suspendedGate = evaluateParentApprovalGate({
    role: "parent",
    parent_approval_status: "suspended",
    parent_rejection_reason: null,
  });
  assert.equal(suspendedGate.allowed, false);

  const approvedGate = evaluateParentApprovalGate({
    role: "parent",
    parent_approval_status: "approved",
    parent_rejection_reason: null,
  });
  assert.equal(approvedGate.allowed, true);
});

/* -------------------------------------------------------------------------- */
/* MODULE 4: Booking Dispute Management System                                */
/* -------------------------------------------------------------------------- */

await test("M4.1 Dispute validation checks UUID, category, subject/description bounds & closed transition lock", () => {
  const valid = validateCreateDisputeInput({
    bookingId: "00000000-0000-4000-8000-000000000010",
    category: "safety_concern",
    subject: "Delayed pickup communication",
    description: "Provider staff did not log handover timestamp on synthetic test check.",
  });
  assert.equal(valid.ok, true);

  const invalid = validateCreateDisputeInput({
    bookingId: "not-a-uuid",
    category: "invalid_cat",
    subject: "ab",
    description: "short",
  });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.fieldErrors.bookingId);
  assert.ok(invalid.fieldErrors.category);

  assert.equal(validateDisputeMessageInput(""), "Response message must be between 1 and 1500 characters.");
  assert.equal(validateDisputeMessageInput("Valid follow-up note"), null);

  assert.equal(canTransitionDisputeStatus("opened", "under_review"), true);
  assert.equal(canTransitionDisputeStatus("closed", "under_review"), false);
});

await test("M4.2 Dispute RLS & visibility SQL keeps internal admin notes restricted to admin role", () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), "supabase/proposed/20261224040000_step2_marketplace_modules.sql"),
    "utf8",
  );
  assert.ok(sql.includes("is_internal_admin_note = false"), "Expected RLS clause excluding internal notes for non-admins");
  assert.ok(sql.includes("public.is_admin()"), "Expected admin-only gate in dispute SQL policies/RPCs");
});

/* -------------------------------------------------------------------------- */
/* MODULE 5: Dynamic Service Categories & Age Groups                          */
/* -------------------------------------------------------------------------- */

await test("M5.1 Dynamic service categories & age-group validation + overlap rejection", () => {
  const catOk = validateServiceCategoryInput({
    name: "Evening Enrichment",
    slug: "",
    description: "Structured supervised evening sessions",
    displayOrder: 6,
  });
  assert.equal(catOk.ok, true);
  if (catOk.ok) {
    assert.equal(catOk.data.slug, "evening-enrichment");
  }

  const ageBad = validateAgeGroupInput({
    name: "Invalid Group",
    minAgeMonths: 24,
    maxAgeMonths: 12,
  });
  assert.equal(ageBad.ok, false);

  const ageOk = validateAgeGroupInput({
    name: "After School Teens",
    slug: "after_school",
    minAgeMonths: 145,
    maxAgeMonths: 180,
    displayOrder: 5,
    isActive: true,
  });
  assert.equal(ageOk.ok, true);
  assert.equal(
    hasActiveAgeGroupOverlap(
      { minAgeMonths: 145, maxAgeMonths: 180, isActive: true },
      DEFAULT_FALLBACK_AGE_GROUPS,
    ),
    false,
  );
  assert.equal(
    hasActiveAgeGroupOverlap(
      { minAgeMonths: 30, maxAgeMonths: 40, isActive: true },
      DEFAULT_FALLBACK_AGE_GROUPS,
    ),
    true,
  );

  // Dynamic ageGroup slug match inside discovery filtering
  const dynamicAgeMatch = filterAndSortDiscoveryCenters(syntheticCenters, {
    ageGroup: "after_school",
  });
  assert.equal(dynamicAgeMatch.length, 1);
  assert.equal(dynamicAgeMatch[0].id, "00000000-0000-4000-8000-000000000003");
});

/* -------------------------------------------------------------------------- */
/* MODULE 6: Safety Certification Verification                                */
/* -------------------------------------------------------------------------- */

await test("M6.1 Certification expiry & public-badge eligibility rules enforce privacy and safety", () => {
  const fixedNow = new Date("2027-06-15T12:00:00Z");

  assert.equal(isCertificationExpired("2027-06-14", fixedNow), true);
  assert.equal(isCertificationExpired("2027-06-15", fixedNow), true);
  assert.equal(isCertificationExpired("2027-06-30", fixedNow), false);
  assert.equal(isCertificationExpiringSoon("2027-06-30", 30, fixedNow), true);
  assert.equal(isCertificationExpiringSoon("2027-09-30", 30, fixedNow), false);

  assert.equal(
    isPubliclyVerifiableCertification(
      {
        certification_status: "verified",
        document_type: "safety_inspection",
        expires_at: "2027-12-31",
      },
      fixedNow,
    ),
    true,
  );

  // Private gov ID & background check documents must NEVER qualify for public badges
  assert.equal(
    isPubliclyVerifiableCertification(
      {
        certification_status: "verified",
        document_type: "government_id",
        expires_at: "2027-12-31",
      },
      fixedNow,
    ),
    false,
  );
  assert.equal(
    isPubliclyVerifiableCertification(
      {
        certification_status: "verified",
        document_type: "background_check",
        expires_at: "2027-12-31",
      },
      fixedNow,
    ),
    false,
  );
  assert.equal(
    isPubliclyVerifiableCertification(
      {
        certification_status: "verified",
        document_type: "childcare_license",
        expires_at: "2027-06-01",
      },
      fixedNow,
    ),
    false,
  );
});

/* -------------------------------------------------------------------------- */
/* MODULE 7: Admin Analytics & KPI Reporting                                  */
/* -------------------------------------------------------------------------- */

await test("M7.1 KPI conversion/utilization/adoption math handles zero denominators safely & CSV excludes PII", () => {
  assert.equal(computeConversionRatePercent(0, 0), 0);
  assert.equal(computeConversionRatePercent(3, 4), 75);
  assert.equal(computeUtilizationPercent(0, 0), 0);
  assert.equal(computeUtilizationPercent(5, 8), 62.5);
  assert.equal(computeSubscriptionAdoptionPercent(0, 0), 0);
  assert.equal(computeSubscriptionAdoptionPercent(2, 5), 40);

  const csv = formatAdminKpiCsv({
    window: { startDate: "2027-01-01", endDate: "2027-03-31", cityFilter: "=CMD()" },
    users: {
      totalParents: 10,
      totalProviders: 4,
      totalRegistered: 15,
      approvedParents: 8,
      pendingParents: 2,
      periodNewParents: 3,
      periodNewProviders: 1,
    },
    providers: { verified: 3, pending: 1, rejected: 0, periodApplications: 1 },
    centers: {
      published: 5,
      pending: 1,
      total: 6,
      cityDistribution: [{ city: "Bengaluru", total: 6, published: 5 }],
    },
    bookings: {
      totalInPeriod: 20,
      requested: 5,
      accepted: 10,
      completed: 2,
      rejected: 2,
      cancelled: 1,
      conversionRatePercent: 60,
    },
    subscriptions: { activeSubscriptions: 3, adoptionRatePercent: 37.5 },
    utilization: { totalCapacity: 40, totalBooked: 25, averageUtilizationPercent: 62.5 },
    satisfaction: { publishedReviews: 12, averageRating: 4.85 },
    operations: {
      pendingDisputes: 1,
      resolvedDisputes: 2,
      expiringCertifications30d: 1,
      pendingCaregiverVerifications: 0,
    },
    demoPayments: {
      isDemoOnly: true,
      totalTransactions: 9,
      successfulCount: 7,
      failedCount: 1,
      cancelledCount: 1,
    },
  });

  assert.ok(csv.includes("Section,Metric,Value"));
  assert.ok(csv.includes("Demo Payments (Simulated Only)"));
  // CSV formula-injection neutralization check
  assert.ok(csv.includes(`"'=CMD()"`), "Formula-like string must be prefixed before CSV export");
  // Zero real PII keywords or personal columns
  assert.equal(/\bemail\b|\bphone\b|\bchild_id\b|\baddress\b/i.test(csv), false);
});

console.log(`\nSummary: ${passed} passed, ${failures.length} failed.`);
if (failures.length > 0) {
  process.exit(1);
}
