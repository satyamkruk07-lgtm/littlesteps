export interface AdminKpiAnalytics {
  window: {
    startDate: string;
    endDate: string;
    cityFilter: string | null;
  };
  users: {
    totalParents: number;
    totalProviders: number;
    totalRegistered: number;
    approvedParents: number;
    pendingParents: number;
    periodNewParents: number;
    periodNewProviders: number;
  };
  providers: {
    verified: number;
    pending: number;
    rejected: number;
    periodApplications: number;
  };
  centers: {
    published: number;
    pending: number;
    total: number;
    cityDistribution: Array<{ city: string; total: number; published: number }>;
  };
  bookings: {
    totalInPeriod: number;
    requested: number;
    accepted: number;
    completed: number;
    rejected: number;
    cancelled: number;
    conversionRatePercent: number;
  };
  subscriptions: {
    activeSubscriptions: number;
    adoptionRatePercent: number;
  };
  utilization: {
    totalCapacity: number;
    totalBooked: number;
    averageUtilizationPercent: number;
  };
  satisfaction: {
    publishedReviews: number;
    averageRating: number;
  };
  operations: {
    pendingDisputes: number;
    resolvedDisputes: number;
    expiringCertifications30d: number;
    pendingCaregiverVerifications: number;
  };
  demoPayments: {
    isDemoOnly: true;
    totalTransactions: number;
    successfulCount: number;
    failedCount: number;
    cancelledCount: number;
  };
}

export function roundOneDecimal(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function computeConversionRatePercent(
  acceptedOrCompleted: number,
  totalBookings: number,
): number {
  if (!Number.isFinite(totalBookings) || totalBookings <= 0) return 0;
  return roundOneDecimal((Math.max(0, acceptedOrCompleted) / totalBookings) * 100);
}

export function computeUtilizationPercent(
  totalBooked: number,
  totalCapacity: number,
): number {
  if (!Number.isFinite(totalCapacity) || totalCapacity <= 0) return 0;
  return roundOneDecimal((Math.max(0, totalBooked) / totalCapacity) * 100);
}

export function computeSubscriptionAdoptionPercent(
  activeSubParentCount: number,
  approvedParentCount: number,
): number {
  if (!Number.isFinite(approvedParentCount) || approvedParentCount <= 0) return 0;
  return roundOneDecimal((Math.max(0, activeSubParentCount) / approvedParentCount) * 100);
}

export function normalizeDateWindow(
  startDate?: string | null,
  endDate?: string | null,
): { startDate: string; endDate: string } {
  const isoPattern = /^\d{4}-\d{2}-\d{2}$/;
  const today = new Date();
  const defaultEnd = today.toISOString().slice(0, 10);
  const resolvedEnd = endDate && isoPattern.test(endDate) ? endDate : defaultEnd;

  const endMs = new Date(`${resolvedEnd}T00:00:00Z`).getTime();
  const defaultStart = new Date(endMs - 90 * 86_400_000).toISOString().slice(0, 10);
  let resolvedStart =
    startDate && isoPattern.test(startDate) ? startDate : defaultStart;

  if (resolvedStart > resolvedEnd) {
    resolvedStart = defaultStart;
  }

  const startMs = new Date(`${resolvedStart}T00:00:00Z`).getTime();
  if ((endMs - startMs) / 86_400_000 > 366) {
    resolvedStart = new Date(endMs - 366 * 86_400_000).toISOString().slice(0, 10);
  }

  return { startDate: resolvedStart, endDate: resolvedEnd };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

/**
 * Generates strictly aggregate KPI CSV output with ZERO PII (no names, emails, user IDs, or children).
 */
export function formatAdminKpiCsv(analytics: AdminKpiAnalytics): string {
  const rows: Array<[string, string, string | number]> = [
    ["Window", "Start Date", analytics.window.startDate],
    ["Window", "End Date", analytics.window.endDate],
    ["Window", "City Filter", analytics.window.cityFilter ?? "All Cities"],
    ["Users", "Total Parents (Active)", analytics.users.totalParents],
    ["Users", "Total Providers (Active)", analytics.users.totalProviders],
    ["Users", "Total Registered Profiles (Active)", analytics.users.totalRegistered],
    ["Users", "Approved Parents", analytics.users.approvedParents],
    ["Users", "Pending Parent Approvals", analytics.users.pendingParents],
    ["Users", "New Parents in Period", analytics.users.periodNewParents],
    ["Users", "New Providers in Period", analytics.users.periodNewProviders],
    ["Providers", "Verified Organizations", analytics.providers.verified],
    ["Providers", "Pending / Under Review", analytics.providers.pending],
    ["Providers", "Rejected / Suspended", analytics.providers.rejected],
    ["Providers", "Applications in Period", analytics.providers.periodApplications],
    ["Centers", "Published Daycare Centres", analytics.centers.published],
    ["Centers", "Draft / Pending Centres", analytics.centers.pending],
    ["Centers", "Total Daycare Centres", analytics.centers.total],
    ["Bookings", "Total Bookings in Period", analytics.bookings.totalInPeriod],
    ["Bookings", "Requested", analytics.bookings.requested],
    ["Bookings", "Accepted", analytics.bookings.accepted],
    ["Bookings", "Completed", analytics.bookings.completed],
    ["Bookings", "Rejected", analytics.bookings.rejected],
    ["Bookings", "Cancelled", analytics.bookings.cancelled],
    [
      "Bookings",
      "Conversion Rate (%)",
      analytics.bookings.conversionRatePercent,
    ],
    [
      "Subscriptions",
      "Active Subscriptions",
      analytics.subscriptions.activeSubscriptions,
    ],
    [
      "Subscriptions",
      "Parent Adoption Rate (%)",
      analytics.subscriptions.adoptionRatePercent,
    ],
    ["Utilization", "Total Published Slot Capacity", analytics.utilization.totalCapacity],
    ["Utilization", "Total Booked Capacity", analytics.utilization.totalBooked],
    [
      "Utilization",
      "Average Utilization Rate (%)",
      analytics.utilization.averageUtilizationPercent,
    ],
    ["Satisfaction", "Published Approved Reviews", analytics.satisfaction.publishedReviews],
    ["Satisfaction", "Average Rating (1-5)", analytics.satisfaction.averageRating],
    ["Operations", "Open / Active Disputes", analytics.operations.pendingDisputes],
    ["Operations", "Resolved / Closed Disputes", analytics.operations.resolvedDisputes],
    [
      "Operations",
      "Verified Certifications Expiring in 30d",
      analytics.operations.expiringCertifications30d,
    ],
    [
      "Operations",
      "Active Caregivers Pending Background Check",
      analytics.operations.pendingCaregiverVerifications,
    ],
    ["Demo Payments (Simulated Only)", "Total Demo Attempts in Period", analytics.demoPayments.totalTransactions],
    ["Demo Payments (Simulated Only)", "Simulated Successful", analytics.demoPayments.successfulCount],
    ["Demo Payments (Simulated Only)", "Simulated Failed", analytics.demoPayments.failedCount],
    ["Demo Payments (Simulated Only)", "Simulated Cancelled", analytics.demoPayments.cancelledCount],
  ];

  for (const c of analytics.centers.cityDistribution) {
    rows.push(["City Distribution", `${c.city} (Total / Published)`, `${c.total} / ${c.published}`]);
  }

  return [
    "Section,Metric,Value",
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}
