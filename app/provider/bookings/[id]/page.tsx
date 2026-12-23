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
} from "@/components/parent/ParentIcons";
import {
  AgeGroupBadge,
  BookingStatusBadge,
  DemoPaymentStatusBadge,
} from "@/components/parent/StatusBadge";
import { BookingStatusTimeline } from "@/components/bookings/BookingStatusTimeline";
import { ProviderBookingActions } from "@/features/provider/components/ProviderBookingActions";
import { getProviderBookingDetail } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  formatCurrency,
  formatDate,
  formatShortDate,
  formatTimeRange,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Manage Booking · Provider Console · Little Steps",
  description: "Accept, reject, cancel, or complete a booking request safely.",
};

async function ProviderBookingDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [ctx, routeParams] = await Promise.all([
    requireRole(["provider"], { nextPath: "/provider/bookings" }),
    params,
  ]);
  const provider = ctx.providerProfile;
  if (!provider) notFound();

  const res = await getProviderBookingDetail(routeParams.id, provider.id);
  if (res.error) return <ErrorState message={res.error} retryHref="/provider/bookings" />;
  if (!res.data) notFound();

  const booking = res.data;

  return (
    <div className="space-y-6">
      <Link
        href="/provider/bookings"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to Bookings
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-8 lg:col-span-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-foreground/8 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <BookingStatusBadge status={booking.status} />
                <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                  {booking.booking_type}
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-bold text-foreground">
                {booking.center?.name ?? "Daycare Centre"}
              </h1>
              <p className="mt-1 text-xs text-foreground-muted">
                {booking.pricing_plan?.name ?? "Pricing plan"}
              </p>
            </div>

            <div className="sm:text-right">
              <p className="text-[11px] font-medium text-foreground-muted">Booking total</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">
                {formatCurrency(booking.total_price_cents, booking.currency)}
              </p>
              <p className="font-mono text-[10px] text-foreground-muted">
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
              <dd className="mt-1.5 space-y-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <CalendarIcon className="h-4 w-4 text-peach-accent" />
                  {formatShortDate(booking.starts_at)}
                </p>
                <p className="flex items-center gap-1.5 text-xs text-foreground-muted">
                  <ClockIcon className="h-3.5 w-3.5 text-sky-accent" />
                  {formatTimeRange(booking.starts_at, booking.ends_at)}
                </p>
              </dd>
            </div>

            <div className="rounded-2xl bg-surface/75 p-4">
              <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Child Profile (Minimal PII)
              </dt>
              <dd className="mt-1.5">
                {booking.child ? (
                  <>
                    <p className="text-sm font-bold text-foreground">
                      {booking.child.first_name}
                    </p>
                    <div className="mt-1">
                      <AgeGroupBadge ageGroup={booking.child.age_group} />
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-foreground-muted">
                    Hidden after booking reaches terminal status.
                  </p>
                )}
              </dd>
            </div>
          </dl>

          {booking.parent_notes ? (
            <div className="rounded-2xl border border-foreground/8 bg-background p-4">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Parent Note
              </p>
              <p className="mt-1.5 text-sm text-foreground">{booking.parent_notes}</p>
            </div>
          ) : null}

          {booking.provider_notes ? (
            <div className="rounded-2xl border border-[#B3CEEC] bg-sky-soft/45 p-4">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-[#214B73] uppercase">
                Your Previous Note
              </p>
              <p className="mt-1.5 text-sm text-foreground">{booking.provider_notes}</p>
            </div>
          ) : null}

          <p className="border-t border-foreground/8 pt-4 font-mono text-[10px] text-foreground-muted break-all">
            Ref: #{booking.id.slice(0, 8)} · Booking ID: {booking.id} · Updated{" "}
            {formatDate(booking.status_changed_at)}
            {booking.slot_id ? ` · Slot: ${booking.slot_id.slice(0, 8)}` : ""}
            {booking.subscription_id ? ` · Sub: ${booking.subscription_id.slice(0, 8)}` : ""}
          </p>
        </section>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-foreground">Demo Payment Status</h2>
              {booking.latest_payment ? (
                <DemoPaymentStatusBadge status={booking.latest_payment.payment_status} />
              ) : booking.booking_type === "monthly" ? (
                <span className="rounded-full bg-lavender-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#4E3B87]">
                  Monthly Plan
                </span>
              ) : null}
            </div>

            {booking.booking_type === "monthly" ? (
              <p className="text-xs leading-relaxed text-foreground-muted">
                Covered under the parent&apos;s monthly subscription plan.
              </p>
            ) : booking.latest_payment ? (
              <dl className="space-y-1.5 rounded-2xl bg-surface/65 p-3.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-foreground-muted">Mode</dt>
                  <dd className="font-mono font-bold text-[#6F5512]">DEMO</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-foreground-muted">Reference</dt>
                  <dd className="font-mono font-semibold text-foreground">
                    {booking.latest_payment.transaction_reference}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-foreground-muted">Amount (Demo)</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {formatCurrency(
                      booking.latest_payment.amount_cents,
                      booking.latest_payment.currency,
                    )}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs leading-relaxed text-foreground-muted">
                No demo checkout transaction recorded for this booking yet.
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-foreground-muted">
              Evaluation mode only. Booking acceptance/rejection remains under provider authority.
            </p>
          </div>

          <div className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="mb-4 text-base font-bold text-foreground">
              Manage Booking
            </h2>
            <ProviderBookingActions
              bookingId={booking.id}
              status={booking.status}
              postCompletionContactAuthorized={booking.post_completion_contact_authorized}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ProviderBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderBookingDetailContent params={params} />
    </Suspense>
  );
}
