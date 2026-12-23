import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DemoNoticeBanner } from "@/components/payments/DemoNoticeBanner";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowRightIcon,
  CalendarIcon,
  RepeatIcon,
} from "@/components/parent/ParentIcons";
import { DollarIcon } from "@/components/provider/ProviderIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DemoPaymentStatusBadge } from "@/components/parent/StatusBadge";
import { requireRole } from "@/lib/auth/require-role";
import { formatCurrency, formatDate } from "@/lib/parent/format";
import { getParentPayments } from "@/lib/parent/queries";
import type { DemoPaymentStatus } from "@/types/parent";

export const metadata: Metadata = {
  title: "Demo Payments · Parent Studio · Little Steps",
  description: "View simulated demo payment history, statuses, and printable demo receipts.",
};

const TABS: Array<{ key: "all" | DemoPaymentStatus; label: string }> = [
  { key: "all", label: "All" },
  { key: "successful", label: "Successful" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Cancelled" },
];

async function ParentPaymentsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/payments" }),
    searchParams,
  ]);

  const res = await getParentPayments(ctx.userId);
  const rawTab = typeof params.status === "string" ? params.status : "all";
  const activeTab = TABS.some((t) => t.key === rawTab)
    ? (rawTab as "all" | DemoPaymentStatus)
    : "all";
  const kindFilter =
    params.kind === "booking" || params.kind === "subscription" ? params.kind : "all";

  const payments = res.data.payments;
  const filtered = payments.filter((p) => {
    if (activeTab !== "all" && p.payment_status !== activeTab) return false;
    if (kindFilter === "booking" && !p.booking_id) return false;
    if (kindFilter === "subscription" && !p.subscription_id) return false;
    return true;
  });

  const successful = payments.filter((p) => p.payment_status === "successful");
  const failedOrCancelled = payments.filter(
    (p) => p.payment_status === "failed" || p.payment_status === "cancelled",
  );
  const totalByCurrency = new Map<string, number>();
  for (const p of successful) {
    totalByCurrency.set(
      p.currency,
      (totalByCurrency.get(p.currency) ?? 0) + p.amount_cents,
    );
  }
  const totalLabel =
    totalByCurrency.size === 0
      ? "$0 (DEMO)"
      : Array.from(totalByCurrency.entries())
          .map(([curr, cents]) => `${formatCurrency(cents, curr)} (DEMO)`)
          .join(" · ");

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Evaluation Billing"
        title="Demo"
        accentWord="Payments"
        description="Track simulated demo transactions and open printable demo receipts for bookings and monthly plans."
        actions={
          <Link
            href="/parent/bookings"
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            View Bookings
          </Link>
        }
      />

      <DemoNoticeBanner variant="checkout" />

      {res.data.schemaPending ? (
        <div className="rounded-2xl border border-[#EAD389] bg-[#FFFDF9] p-5 text-xs leading-relaxed text-[#6F5512]">
          <strong className="font-semibold">Database Migration Pending Approval:</strong>{" "}
          The <code className="font-mono">public.payments</code> table is staged in{" "}
          <code className="font-mono">supabase/proposed/20261221100000_demo_payments.sql</code>.
          Once approved and applied, completed demo transactions will appear here automatically.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
            Successful (DEMO)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#1E543E] tabular-nums">
            {successful.length}
          </p>
        </div>
        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
            Failed / Cancelled (DEMO)
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
            {failedOrCancelled.length}
          </p>
        </div>
        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
            Simulated Total (DEMO)
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
            {totalLabel}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter payment status">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const qs = new URLSearchParams();
            if (tab.key !== "all") qs.set("status", tab.key);
            if (kindFilter !== "all") qs.set("kind", kindFilter);
            const href = qs.toString() ? `/parent/payments?${qs.toString()}` : "/parent/payments";
            return (
              <Link
                key={tab.key}
                href={href}
                role="tab"
                aria-selected={isActive}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? "border-foreground bg-foreground text-background"
                    : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "booking", "subscription"] as const).map((k) => {
            const isActive = kindFilter === k;
            const qs = new URLSearchParams();
            if (activeTab !== "all") qs.set("status", activeTab);
            if (k !== "all") qs.set("kind", k);
            const href = qs.toString() ? `/parent/payments?${qs.toString()}` : "/parent/payments";
            return (
              <Link
                key={k}
                href={href}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold capitalize transition ${
                  isActive
                    ? "border-foreground bg-surface text-foreground"
                    : "border-foreground/10 bg-background text-foreground-muted hover:text-foreground"
                }`}
              >
                {k === "all" ? "All Types" : `${k}s`}
              </Link>
            );
          })}
        </div>
      </div>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="No demo transactions yet"
          description="Submit a booking or monthly subscription request, then complete Demo Checkout to generate your simulated payment history and demo receipt."
          actionLabel="Explore Daycare Centres"
          actionHref="/parent/daycare"
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const isBooking = Boolean(p.booking_id);
            const childName = isBooking
              ? p.booking?.child?.first_name
              : p.subscription?.child?.first_name;
            const planName = isBooking
              ? p.booking?.pricing_plan?.name
              : p.subscription?.pricing_plan?.name;
            const checkoutHref = isBooking
              ? `/parent/payments/checkout?bookingId=${p.booking_id}`
              : `/parent/payments/checkout?subscriptionId=${p.subscription_id}`;

            return (
              <article
                key={p.id}
                className="flex flex-col gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <DemoPaymentStatusBadge status={p.payment_status} />
                    <span className="rounded-full bg-sun-soft/90 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#6F5512]">
                      DEMO
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                      {isBooking ? (
                        <CalendarIcon className="h-3 w-3" />
                      ) : (
                        <RepeatIcon className="h-3 w-3" />
                      )}
                      {isBooking ? "Booking" : "Subscription"}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-foreground-muted">
                      {p.transaction_reference}
                    </span>
                  </div>

                  <h2 className="truncate text-base font-bold text-foreground">
                    {p.center?.name ?? "Verified Daycare Centre"}
                    {childName ? ` · ${childName}` : ""}
                  </h2>
                  <p className="text-xs text-foreground-muted">
                    {planName ?? (isBooking ? "Drop-in Care" : "Monthly Plan")} ·{" "}
                    {p.payment_method} · {formatDate(p.paid_at ?? p.created_at)}
                  </p>
                  {p.failure_reason ? (
                    <p className="text-xs text-[#8A2C1D]">{p.failure_reason}</p>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-foreground/8 pt-3.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                  <div className="sm:text-right">
                    <p className="font-mono text-[10px] text-foreground-muted uppercase">
                      Simulated Amount
                    </p>
                    <p className="text-lg font-bold text-foreground tabular-nums">
                      {formatCurrency(p.amount_cents, p.currency)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/parent/payments/receipt/${p.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface"
                    >
                      Demo Receipt
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                    {p.payment_status !== "successful" ? (
                      <Link
                        href={checkoutHref}
                        className="inline-flex items-center rounded-full bg-foreground px-3.5 py-1.5 text-xs font-semibold text-background transition hover:bg-foreground/90"
                      >
                        Retry Demo Pay
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ParentPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ParentPaymentsContent searchParams={searchParams} />
    </Suspense>
  );
}
