import Link from "next/link";
import {
  formatCurrency,
  formatShortDate,
  formatTimeRange,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import {
  ArrowRightIcon,
  CalendarIcon,
  ClockIcon,
} from "@/components/parent/ParentIcons";
import {
  BookingStatusBadge,
  DemoPaymentStatusBadge,
} from "@/components/parent/StatusBadge";
import type { BookingListItem } from "@/types/parent";

export interface BookingCardProps {
  booking: BookingListItem;
}

export function BookingCard({ booking }: BookingCardProps) {
  return (
    <article className="flex flex-col gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] transition duration-200 hover:border-foreground/15 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <BookingStatusBadge status={booking.status} />
          {booking.latest_payment ? (
            <DemoPaymentStatusBadge status={booking.latest_payment.payment_status} />
          ) : booking.booking_type === "monthly" ? (
            <span className="rounded-full bg-lavender-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#4E3B87]">
              Monthly Plan
            </span>
          ) : null}
          <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            {booking.booking_type}
          </span>
          <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-mono text-[10px] text-foreground-muted">
            #{booking.id.slice(0, 8)}
          </span>
        </div>

        <div>
          <h3 className="truncate text-base font-bold text-foreground">
            {booking.center?.name ?? "Verified Daycare Center"}
          </h3>
          <p className="text-xs text-foreground-muted">
            For{" "}
            <strong className="font-semibold text-foreground">
              {booking.child?.first_name ?? "Child"}
            </strong>
            {booking.center ? ` · ${booking.center.city}, ${booking.center.state}` : ""}
            {booking.pricing_plan ? ` · ${booking.pricing_plan.name}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarIcon className="h-3.5 w-3.5 text-peach-accent" />
            {formatShortDate(booking.starts_at)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ClockIcon className="h-3.5 w-3.5 text-sky-accent" />
            {formatTimeRange(booking.starts_at, booking.ends_at)}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-foreground/8 pt-3.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
        <div className="sm:text-right">
          <p className="text-[11px] font-medium text-foreground-muted">Booking total</p>
          <p className="text-base font-bold text-foreground tabular-nums">
            {formatCurrency(booking.total_price_cents, booking.currency)}
          </p>
          <p className="text-[10px] text-foreground-muted">
            {PAYMENT_STATUS_LABELS[booking.payment_status]}
          </p>
        </div>

        <Link
          href={`/parent/bookings/${booking.id}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          Details
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
        {booking.booking_type !== "monthly" &&
        booking.total_price_cents > 0 &&
        (booking.status === "requested" || booking.status === "accepted") &&
        booking.latest_payment?.payment_status !== "successful" ? (
          <Link
            href={`/parent/payments/checkout?bookingId=${booking.id}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background transition hover:bg-foreground/90"
          >
            Demo Pay
          </Link>
        ) : booking.latest_payment?.payment_status === "successful" ? (
          <Link
            href={`/parent/payments/receipt/${booking.latest_payment.id}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-1.5 text-xs font-semibold text-[#1E543E] transition hover:bg-mint-soft"
          >
            Demo Receipt
          </Link>
        ) : null}
      </div>
    </article>
  );
}
