import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import {
  HorizontalDistributionList,
  MetricBarChart,
} from "@/components/admin/MetricBarChart";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AdminKpiAnalyticsSection } from "@/features/admin/components/AdminKpiAnalyticsSection";
import { getAdminKpiAnalyticsData, getAdminReportsData } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  BOOKING_STATUS_META,
  SUBSCRIPTION_STATUS_META,
} from "@/lib/parent/format";
import {
  DOCUMENT_TYPE_LABELS,
  VERIFICATION_STATUS_META,
} from "@/lib/provider/format";
import type { VerificationStatus } from "@/types/auth";
import type { BookingStatus, SubscriptionStatus } from "@/types/parent";

export const metadata: Metadata = {
  title: "Reports & Analytics · Admin Console · Little Steps",
  description: "Live 6-month marketplace trends and operational breakdowns computed directly from Supabase.",
};

const VERIF_COLORS: Record<VerificationStatus, string> = {
  pending: "bg-[#C79624]",
  under_review: "bg-sky-accent",
  approved: "bg-mint-accent",
  rejected: "bg-[#C94B38]",
  suspended: "bg-[#8A2C1D]",
};

const BOOKING_COLORS: Record<BookingStatus, string> = {
  requested: "bg-[#C79624]",
  accepted: "bg-mint-accent",
  completed: "bg-sky-accent",
  rejected: "bg-[#C94B38]",
  cancelled: "bg-foreground/35",
};

const SUB_COLORS: Record<SubscriptionStatus, string> = {
  pending: "bg-[#C79624]",
  active: "bg-mint-accent",
  paused: "bg-lavender-accent",
  cancelled: "bg-foreground/35",
  expired: "bg-foreground/20",
};

async function AdminReportsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/reports" }),
    searchParams,
  ]);
  const startDate = typeof params.startDate === "string" ? params.startDate : undefined;
  const endDate = typeof params.endDate === "string" ? params.endDate : undefined;
  const city = typeof params.city === "string" ? params.city : undefined;

  const [res, kpiRes] = await Promise.all([
    getAdminReportsData(),
    getAdminKpiAnalyticsData({ startDate, endDate, city }),
  ]);
  const data = res.data;

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="System Analytics"
        title="Reports &"
        accentWord="Analytics"
        description="Real-time aggregations computed from live PostgreSQL records across a rolling window and customizable date range. Zero PII is included in reports or CSV exports."
      />

      <AdminKpiAnalyticsSection
        analytics={kpiRes.analytics}
        availableCities={kpiRes.availableCities}
        usingPreMigrationFallback={kpiRes.usingFallback}
      />

      {res.error ? <ErrorState message={res.error} /> : null}

      <div className="rounded-[1.5rem] border border-foreground/8 bg-surface/75 px-5 py-3 text-xs text-foreground-muted">
        <strong className="text-foreground">Scope note:</strong> Monthly charts cover the last 6
        calendar months computed directly from <code className="font-mono text-[11px]">created_at</code>{" "}
        timestamps (up to 2,000 profiles/providers/subscriptions/reviews/documents and 3,000 bookings per snapshot).
        No separate analytics warehouse or export audit-log table exists yet.
      </div>

      {/* 6-Month Rolling Bar Charts */}
      <div className="grid gap-5 lg:grid-cols-3">
        <MetricBarChart
          title="Parent Registrations"
          subtitle="Last 6 months · profiles.role = parent"
          data={data.parentRegistrationsByMonth}
          tone="peach"
        />
        <MetricBarChart
          title="Provider Applications"
          subtitle="Last 6 months · provider_profiles"
          data={data.providerRegistrationsByMonth}
          tone="sky"
        />
        <MetricBarChart
          title="Bookings Created"
          subtitle="Last 6 months · all booking statuses"
          data={data.bookingsByMonth}
          tone="mint"
        />
      </div>

      {/* Operational Distributions */}
      <div className="grid gap-5 lg:grid-cols-2">
        <HorizontalDistributionList
          title="Provider Verification Breakdown"
          subtitle="Current status across all provider organizations"
          items={data.verificationBreakdown.map((item) => ({
            label: VERIFICATION_STATUS_META[item.status].label,
            count: item.count,
            colorClass: VERIF_COLORS[item.status],
          }))}
        />

        <HorizontalDistributionList
          title="Daycare Centre Publication"
          subtitle="Live discovery vs draft / unpublished listings"
          items={[
            {
              label: "Published (live)",
              count: data.centerPublication.published,
              colorClass: "bg-mint-accent",
            },
            {
              label: "Draft / Unpublished",
              count: data.centerPublication.draft,
              colorClass: "bg-peach-accent",
            },
          ]}
        />

        <HorizontalDistributionList
          title="Booking Status Distribution"
          subtitle="All recorded bookings by lifecycle stage"
          items={data.bookingStatusBreakdown.map((item) => ({
            label: BOOKING_STATUS_META[item.status].label,
            count: item.count,
            colorClass: BOOKING_COLORS[item.status],
          }))}
        />

        <HorizontalDistributionList
          title="Subscription Status Distribution"
          subtitle="Monthly plans across pending, active, paused, and ended states"
          items={data.subscriptionStatusBreakdown.map((item) => ({
            label: SUBSCRIPTION_STATUS_META[item.status].label,
            count: item.count,
            colorClass: SUB_COLORS[item.status],
          }))}
        />

        <HorizontalDistributionList
          title="Review Rating Distribution"
          subtitle="Ratings recorded on verified completed-booking reviews"
          items={data.ratingDistribution.map((item) => ({
            label: `${item.rating} Star${item.rating === 1 ? "" : "s"}`,
            count: item.count,
            colorClass: item.rating >= 4 ? "bg-mint-accent" : item.rating === 3 ? "bg-[#C79624]" : "bg-[#C94B38]",
          }))}
        />

        <HorizontalDistributionList
          title="Document Vault Statuses"
          subtitle="Uploaded verification files by review outcome"
          items={data.documentStatusBreakdown.map((item) => ({
            label: VERIFICATION_STATUS_META[item.status].label,
            count: item.count,
            colorClass: VERIF_COLORS[item.status],
          }))}
        />
      </div>

      <HorizontalDistributionList
        title="Documents by Verification Type"
        subtitle="Breakdown of private bucket uploads across required credential categories"
        items={data.documentTypeBreakdown.map((item) => ({
          label: DOCUMENT_TYPE_LABELS[item.type],
          count: item.count,
          colorClass: "bg-lavender-accent",
        }))}
      />
    </div>
  );
}

export default function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <AdminReportsContent searchParams={searchParams} />
    </Suspense>
  );
}
