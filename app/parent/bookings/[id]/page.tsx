import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowLeftIcon,
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
} from "@/components/parent/ParentIcons";
import {
  AgeGroupBadge,
  BookingStatusBadge,
  DemoPaymentStatusBadge,
} from "@/components/parent/StatusBadge";
import { BookingStatusTimeline } from "@/components/bookings/BookingStatusTimeline";
import { BookingDetailActions } from "@/features/parent/components/BookingDetailActions";
import { requireRole } from "@/lib/auth/require-role";
import {
  DEMO_PAYMENT_NOTICE,
  formatCurrency,
  formatDate,
  formatShortDate,
  formatTimeRange,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import { getParentBookingDetail } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Booking Details · Parent Studio · Little Steps",
  description: "View booking timeline, status, pricing, cancellation, and contact privacy controls.",
};

async function BookingDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [ctx, routeParams] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/bookings" }),
    params,
  ]);
  const res = await getParentBookingDetail(routeParams.id, ctx.userId);

  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/parent/bookings"
        retryLabel="Back to Bookings"
      />
    );
  }

  if (!res.data) {
    notFound();
  }

  const { booking, existingReviewId } = res.data;
  const demoPayment = booking.latest_payment ?? null;
  const canPayDemo =
    booking.booking_type !== "monthly" &&
    booking.total_price_cents > 0 &&
    (booking.status === "requested" || booking.status === "accepted") &&
    demoPayment?.payment_status !== "successful";

  return (
    <div className="space-y-6">
      <Link
        href="/parent/bookings"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted transition hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to Bookings
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] sm:p-8 lg:col-span-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-foreground/8 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <BookingStatusBadge status={booking.status} />
                <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                  {booking.booking_type}
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-foreground">
                {booking.center?.name ?? "Verified Daycare Center"}
              </h1>
              {booking.center ? (
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-foreground-muted">
                  <MapPinIcon className="h-3.5 w-3.5" />
                  {booking.center.address_line1 ? `${booking.center.address_line1} · ` : ""}
                  {booking.center.city}, {booking.center.state}
                </p>
              ) : null}
            </div>

            <div className="sm:text-right">
              <p className="text-[11px] font-medium text-foreground-muted">
                Authoritative booking total
              </p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {formatCurrency(booking.total_price_cents, booking.currency)}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-foreground-muted">
                {PAYMENT_STATUS_LABELS[booking.payment_status]}
              </p>
            </div>
          </div>

          <BookingStatusTimeline
            status={booking.status}
            createdAt={booking.created_at}
            statusChangedAt={booking.status_changed_at}
          />

          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-surface/75 p-4">
              <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Care Window
              </dt>
              <dd className="mt-1.5 space-y-1 text-sm font-semibold text-foreground">
                <p className="flex items-center gap-1.5">
                  <CalendarIcon className="h-4 w-4 text-peach-accent" />
                  {formatShortDate(booking.starts_at)}
                </p>
                <p className="flex items-center gap-1.5 text-xs font-medium text-foreground-muted">
                  <ClockIcon className="h-3.5 w-3.5 text-sky-accent" />
                  {formatTimeRange(booking.starts_at, booking.ends_at)}
                </p>
              </dd>
            </div>

            <div className="rounded-2xl bg-surface/75 p-4">
              <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Child Profile
              </dt>
              <dd className="mt-1.5">
                <p className="text-sm font-bold text-foreground">
                  {booking.child?.first_name ?? "Child"}
                </p>
                {booking.child?.age_group ? (
                  <div className="mt-1">
                    <AgeGroupBadge ageGroup={booking.child.age_group} />
                  </div>
                ) : null}
              </dd>
            </div>

            <div className="rounded-2xl bg-surface/55 p-4">
              <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Pricing Plan
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {booking.pricing_plan?.name ?? "Standard Plan"}
              </dd>
            </div>

            <div className="rounded-2xl bg-surface/55 p-4">
              <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Last Status Update
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {formatDate(booking.status_changed_at)}
              </dd>
            </div>
          </dl>

          {booking.parent_notes ? (
            <div className="rounded-2xl border border-foreground/8 bg-background p-4">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Your Notes
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                {booking.parent_notes}
              </p>
            </div>
          ) : null}

          {booking.provider_notes ? (
            <div className="rounded-2xl border border-[#B3CEEC] bg-sky-soft/45 p-4">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-[#214B73] uppercase">
                Center Response
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                {booking.provider_notes}
              </p>
            </div>
          ) : null}

          <div className="border-t border-foreground/8 pt-4 font-mono text-[10px] text-foreground-muted break-all">
            Booking Ref: #{booking.id.slice(0, 8)} · Full ID: {booking.id} · Submitted{" "}
            {formatDate(booking.created_at)}
            {booking.subscription_id ? ` · Subscription: ${booking.subscription_id.slice(0, 8)}` : ""}
          </div>
        </section>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-foreground">Demo Payment</h2>
              {demoPayment ? (
                <DemoPaymentStatusBadge status={demoPayment.payment_status} />
              ) : booking.booking_type === "monthly" ? (
                <span className="rounded-full bg-lavender-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#4E3B87]">
                  Monthly Plan
                </span>
              ) : null}
            </div>

            {booking.booking_type === "monthly" ? (
              <p className="text-xs leading-relaxed text-foreground-muted">
                This care session is covered by your monthly subscription plan ($0 additional
                checkout charge).
              </p>
            ) : demoPayment?.payment_status === "successful" ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/55 p-3.5 space-y-1 text-[#1E543E]">
                  <p className="font-mono text-[10px] font-bold uppercase">
                    DEMO · {demoPayment.transaction_reference}
                  </p>
                  <p className="font-semibold">
                    Simulated payment of{" "}
                    {formatCurrency(demoPayment.amount_cents, demoPayment.currency)} recorded.
                  </p>
                </div>
                <Link
                  href={`/parent/payments/receipt/${demoPayment.id}`}
                  className="inline-flex w-full items-center justify-center rounded-full bg-foreground px-4 py-2.5 text-xs font-semibold text-background transition hover:bg-foreground/90"
                >
                  View Demo Receipt
                </Link>
              </div>
            ) : canPayDemo ? (
              <div className="space-y-3 text-xs">
                <p className="rounded-xl border border-[#EAD389] bg-sun-soft/70 px-3 py-2 font-mono text-[10px] font-bold text-[#6F5512]">
                  {DEMO_PAYMENT_NOTICE}
                </p>
                <p className="text-foreground-muted leading-relaxed">
                  Complete simulated checkout for{" "}
                  <strong className="text-foreground">
                    {formatCurrency(booking.total_price_cents, booking.currency)}
                  </strong>
                  . Successful demo payment keeps your booking status independent until reviewed by
                  the centre.
                </p>
                <Link
                  href={`/parent/payments/checkout?bookingId=${booking.id}`}
                  className="inline-flex w-full items-center justify-center rounded-full bg-foreground px-4 py-2.5 text-xs font-semibold text-background transition hover:bg-foreground/90"
                >
                  Proceed to Demo Checkout
                </Link>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-foreground-muted">
                Demo checkout is unavailable while this booking is in status{" "}
                <strong className="text-foreground">{booking.status}</strong>.
              </p>
            )}
          </div>

          <div className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
            <h2 className="text-base font-bold text-foreground">Actions & Privacy</h2>
            <BookingDetailActions
              bookingId={booking.id}
              status={booking.status}
              postCompletionContactAuthorized={booking.post_completion_contact_authorized}
              existingReviewId={existingReviewId}
            />

            {booking.center ? (
              <Link
                href={`/parent/daycare/${booking.center.id}`}
                className="inline-flex w-full items-center justify-center rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-surface"
              >
                View Daycare Center
              </Link>
            ) : null}
          </div>

          <div className="rounded-[1.5rem] border border-foreground/8 bg-surface/75 p-4 text-xs leading-relaxed text-foreground-muted">
            Your phone number is never visible to a daycare center while a booking is only{" "}
            <strong className="text-foreground">Pending Review</strong>. It is revealed only once
            accepted (or when you explicitly opt in after completion).
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ParentBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <BookingDetailContent params={params} />
    </Suspense>
  );
}
