import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { DollarIcon } from "@/components/provider/ProviderIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import {
  buildBookingScheduleDisplay,
  buildSubscriptionScheduleDisplay,
  DemoCheckoutPanel,
  type DemoCheckoutTarget,
} from "@/features/parent/components/DemoCheckoutPanel";
import { requireRole } from "@/lib/auth/require-role";
import {
  getParentBookingDetail,
  getParentSubscriptionDetail,
} from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Demo Checkout · Parent Studio · Little Steps",
  description: "Complete a simulated evaluation payment for a booking or monthly subscription.",
};

async function DemoCheckoutContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/payments" }),
    searchParams,
  ]);

  const bookingId =
    typeof params.bookingId === "string" ? params.bookingId.trim() : "";
  const subscriptionId =
    typeof params.subscriptionId === "string" ? params.subscriptionId.trim() : "";

  if ((!bookingId && !subscriptionId) || (bookingId && subscriptionId)) {
    return (
      <EmptyState
        icon={<DollarIcon className="h-6 w-6" />}
        title="Select a booking or monthly plan to pay"
        description="Start Demo Checkout from any upcoming booking or pending/active monthly subscription."
        actionLabel="Go to My Bookings"
        actionHref="/parent/bookings"
      />
    );
  }

  let target: DemoCheckoutTarget | null = null;
  let loadError: string | null = null;
  let ineligibleReason: string | null = null;

  if (bookingId) {
    const res = await getParentBookingDetail(bookingId, ctx.userId);
    loadError = res.error;
    if (res.data) {
      const b = res.data.booking;
      if (b.booking_type === "monthly" || b.total_price_cents <= 0) {
        ineligibleReason =
          "This session is covered under your monthly subscription plan and has no separate checkout charge.";
      } else if (b.status !== "requested" && b.status !== "accepted") {
        ineligibleReason = `Demo checkout is not available because this booking is ${b.status}.`;
      } else {
        const sched = buildBookingScheduleDisplay(b.starts_at, b.ends_at);
        target = {
          kind: "booking",
          id: b.id,
          centerId: b.center_id,
          centerName: b.center?.name ?? "Verified Daycare Centre",
          centerLocation: b.center
            ? `${b.center.city}, ${b.center.state}`
            : "Verified Location",
          childName: b.child?.first_name ?? "Child",
          childAgeGroup: b.child?.age_group ?? null,
          planName: b.pricing_plan?.name ?? "Standard Care Plan",
          amountCents: b.total_price_cents,
          currency: b.currency,
          ...sched,
          bookingType: b.booking_type,
          bookingStatus: b.status,
          existingPayment: b.latest_payment ?? null,
        };
      }
    }
  } else {
    const res = await getParentSubscriptionDetail(subscriptionId, ctx.userId);
    loadError = res.error;
    if (res.data) {
      const s = res.data;
      if (s.status !== "pending" && s.status !== "active") {
        ineligibleReason = `Demo checkout is not available because this subscription is ${s.status}.`;
      } else {
        const sched = buildSubscriptionScheduleDisplay(
          s.current_period_start,
          s.current_period_end,
        );
        target = {
          kind: "subscription",
          id: s.id,
          centerId: s.center_id,
          centerName: s.center?.name ?? "Verified Daycare Centre",
          centerLocation: s.center
            ? `${s.center.city}, ${s.center.state}`
            : "Verified Location",
          childName: s.child?.first_name ?? "Child",
          childAgeGroup: s.child?.age_group ?? null,
          planName: s.pricing_plan?.name ?? "Monthly Care Plan",
          amountCents: s.monthly_price_cents,
          currency: s.currency,
          ...sched,
          subscriptionStatus: s.status,
          includedHoursPerMonth: s.pricing_plan?.included_hours_per_month ?? null,
          existingPayment: s.latest_payment ?? null,
        };
      }
    }
  }

  const initialIdempotencyKey = crypto.randomUUID();

  return (
    <div className="space-y-6">
      <Link
        href={bookingId ? `/parent/bookings/${bookingId}` : "/parent/subscriptions"}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted transition hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        {bookingId ? "Back to Booking Details" : "Back to Subscriptions"}
      </Link>

      <ParentPageHeader
        eyebrow="Evaluation Checkout"
        title="Demo"
        accentWord="Checkout"
        description="Simulated payment experience for Little Steps evaluation. Amounts are computed exclusively on the server."
      />

      {loadError ? (
        <ErrorState message={loadError} />
      ) : ineligibleReason ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="Checkout unavailable for this record"
          description={ineligibleReason}
          actionLabel="View Demo Payments"
          actionHref="/parent/payments"
        />
      ) : !target ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="Record not found"
          description="We could not find that booking or subscription under your parent account."
          actionLabel="Return to Payments"
          actionHref="/parent/payments"
        />
      ) : (
        <DemoCheckoutPanel
          target={target}
          initialIdempotencyKey={initialIdempotencyKey}
        />
      )}
    </div>
  );
}

export default function ParentDemoCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <DemoCheckoutContent searchParams={searchParams} />
    </Suspense>
  );
}
