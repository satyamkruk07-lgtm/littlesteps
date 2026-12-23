import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DemoNoticeBanner } from "@/components/payments/DemoNoticeBanner";
import { PrintReceiptButton } from "@/components/payments/PrintReceiptButton";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { DemoPaymentStatusBadge } from "@/components/parent/StatusBadge";
import { requireRole } from "@/lib/auth/require-role";
import {
  DEMO_RECEIPT_NOTICE,
  formatCurrency,
  formatDate,
  formatShortDate,
  formatTimeRange,
} from "@/lib/parent/format";
import { getParentPaymentDetail } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Demo Receipt · Parent Studio · Little Steps",
  description: "Printable simulated demo payment receipt for Little Steps evaluation.",
};

async function DemoReceiptContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [ctx, routeParams] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/payments" }),
    params,
  ]);

  const res = await getParentPaymentDetail(routeParams.id, ctx.userId);
  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/parent/payments"
        retryLabel="Back to Demo Payments"
      />
    );
  }
  if (!res.data) notFound();

  const p = res.data;
  const isBooking = Boolean(p.booking_id);
  const ts = p.paid_at ?? p.created_at;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/parent/payments"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted transition hover:text-foreground"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Demo Payments
        </Link>
        <PrintReceiptButton />
      </div>

      <DemoNoticeBanner variant="receipt" />

      <article className="rounded-[2rem] border border-foreground/12 bg-[#FFFDF9] p-6 shadow-[0_18px_46px_-28px_rgba(29,35,50,0.22)] sm:p-8 space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-foreground/10 pb-5">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-widest text-foreground-muted uppercase">
              Little Steps · Evaluation Receipt
            </p>
            <h1 className="mt-1 font-serif text-2xl italic font-semibold text-foreground sm:text-3xl">
              Demo Payment Receipt
            </h1>
            <p className="mt-1 font-mono text-xs font-semibold text-foreground-muted">
              {p.transaction_reference}
            </p>
          </div>

          <div className="sm:text-right space-y-1.5">
            <DemoPaymentStatusBadge status={p.payment_status} />
            <p className="text-3xl font-bold text-foreground tabular-nums">
              {formatCurrency(p.amount_cents, p.currency)}
            </p>
            <p className="font-mono text-[10px] font-semibold text-[#6F5512]">
              MODE: DEMO · PROVIDER: DEMO
            </p>
          </div>
        </header>

        <dl className="grid gap-4 text-xs sm:grid-cols-2">
          <div className="rounded-2xl bg-surface/70 p-4">
            <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
              Payer (Parent Account)
            </dt>
            <dd className="mt-1 text-sm font-bold text-foreground">
              {ctx.profile?.full_name || "Parent"}
            </dd>
          </div>
          <div className="rounded-2xl bg-surface/70 p-4">
            <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
              Daycare Centre
            </dt>
            <dd className="mt-1 text-sm font-bold text-foreground">
              {p.center?.name ?? "Verified Daycare Centre"}
              {p.center ? (
                <span className="block text-xs font-normal text-foreground-muted">
                  {p.center.city}, {p.center.state}
                </span>
              ) : null}
            </dd>
          </div>
          <div className="rounded-2xl bg-surface/55 p-4">
            <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
              {isBooking ? "Booking Reference" : "Subscription Reference"}
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-foreground break-all">
              {isBooking ? p.booking_id : p.subscription_id}
            </dd>
          </div>
          <div className="rounded-2xl bg-surface/55 p-4">
            <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
              Payment Method &amp; Timestamp
            </dt>
            <dd className="mt-1 font-semibold text-foreground">
              {p.payment_method} · {formatDate(ts)}
            </dd>
          </div>
          {isBooking && p.booking ? (
            <>
              <div className="rounded-2xl bg-surface/55 p-4">
                <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                  Child &amp; Plan
                </dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {p.booking.child?.first_name ?? "Child"} ·{" "}
                  {p.booking.pricing_plan?.name ?? p.booking.booking_type}
                </dd>
              </div>
              <div className="rounded-2xl bg-surface/55 p-4">
                <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                  Care Window
                </dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {formatShortDate(p.booking.starts_at)} ·{" "}
                  {formatTimeRange(p.booking.starts_at, p.booking.ends_at)}
                </dd>
              </div>
            </>
          ) : p.subscription ? (
            <>
              <div className="rounded-2xl bg-surface/55 p-4">
                <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                  Child &amp; Monthly Plan
                </dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {p.subscription.child?.first_name ?? "Child"} ·{" "}
                  {p.subscription.pricing_plan?.name ?? "Monthly Plan"}
                </dd>
              </div>
              <div className="rounded-2xl bg-surface/55 p-4">
                <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                  Subscription Period
                </dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {formatDate(p.subscription.current_period_start)} –{" "}
                  {formatDate(p.subscription.current_period_end)}
                </dd>
              </div>
            </>
          ) : null}
        </dl>

        {p.failure_reason ? (
          <div className="rounded-2xl border border-[#E8B2A7] bg-[#FFF0EC] p-4 text-xs text-[#8A2C1D]">
            <strong>Simulation Note:</strong> {p.failure_reason}
          </div>
        ) : null}

        <footer className="border-t border-dashed border-foreground/15 pt-4 text-center space-y-2">
          <p className="font-mono text-xs font-bold text-[#6F5512]">
            {DEMO_RECEIPT_NOTICE}
          </p>
          <p className="font-mono text-[10px] text-foreground-muted">
            Record ID: {p.id} · Created {formatDate(p.created_at)}
          </p>
        </footer>
      </article>

      <div className="flex flex-wrap items-center justify-center gap-3 print:hidden">
        {isBooking && p.booking_id ? (
          <Link
            href={`/parent/bookings/${p.booking_id}`}
            className="rounded-full bg-foreground px-5 py-2.5 text-xs font-semibold text-background hover:bg-foreground/90"
          >
            View Booking Details
          </Link>
        ) : (
          <Link
            href="/parent/subscriptions"
            className="rounded-full bg-foreground px-5 py-2.5 text-xs font-semibold text-background hover:bg-foreground/90"
          >
            View Subscriptions
          </Link>
        )}
        {p.payment_status !== "successful" ? (
          <Link
            href={
              isBooking
                ? `/parent/payments/checkout?bookingId=${p.booking_id}`
                : `/parent/payments/checkout?subscriptionId=${p.subscription_id}`
            }
            className="rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-xs font-semibold text-foreground hover:bg-surface"
          >
            Retry Demo Checkout
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export default function ParentDemoReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <DemoReceiptContent params={params} />
    </Suspense>
  );
}
