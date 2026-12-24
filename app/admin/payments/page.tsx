import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { DemoNoticeBanner } from "@/components/payments/DemoNoticeBanner";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowRightIcon,
  CalendarIcon,
  RepeatIcon,
  SearchIcon,
} from "@/components/parent/ParentIcons";
import { DollarIcon } from "@/components/provider/ProviderIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DemoPaymentStatusBadge } from "@/components/parent/StatusBadge";
import { getAdminPaymentsPageData } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatCurrency, formatDate } from "@/lib/parent/format";
import type { AdminPaymentFilterStatus } from "@/types/admin";

export const metadata: Metadata = {
  title: "Demo Payments · Admin Console · Little Steps",
  description:
    "Monitor simulated demo payment transactions across bookings and monthly subscriptions.",
};

const STATUS_FILTERS: Array<{ key: AdminPaymentFilterStatus; label: string }> = [
  { key: "", label: "All" },
  { key: "successful", label: "Successful" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "pending", label: "Pending" },
];

async function AdminPaymentsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/payments" }),
    searchParams,
  ]);

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const rawStatus = typeof params.status === "string" ? params.status : "";
  const status = STATUS_FILTERS.some((s) => s.key === rawStatus)
    ? (rawStatus as AdminPaymentFilterStatus)
    : "";
  const kind =
    params.kind === "booking" || params.kind === "subscription"
      ? params.kind
      : "all";

  const res = await getAdminPaymentsPageData({ status, kind, q });
  const { payments, counts, schemaPending } = res.data;

  const simulatedTotalLabel =
    counts.simulatedTotalsByCurrency.length === 0
      ? "$0 (DEMO)"
      : counts.simulatedTotalsByCurrency
          .map((item) => `${formatCurrency(item.totalCents, item.currency)} (DEMO)`)
          .join(" · ");

  const hasFilters = Boolean(q || status || kind !== "all");

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Evaluation Finance"
        title="Demo"
        accentWord="Payments"
        description="Inspect simulated checkout transactions across bookings and monthly plans. Evaluation values never represent live money."
      />

      <DemoNoticeBanner variant="admin" />

      {schemaPending ? (
        <div className="rounded-2xl border border-[#EAD389] bg-[#FFFDF9] p-5 text-xs leading-relaxed text-[#6F5512]">
          <strong className="font-semibold">Database Migration Pending Approval:</strong>{" "}
          Apply <code className="font-mono">supabase/proposed/20261221100000_demo_payments.sql</code>{" "}
          once approved to enable persistent demo transactions across Parent, Provider, and Admin dashboards.
        </div>
      ) : null}

      {/* Demo KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-foreground/8 bg-[#FFFDF9] p-4">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
            Total Demo Transactions
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
            {counts.total}
          </p>
          <p className="mt-1 font-mono text-[10px] text-foreground-muted">
            {counts.bookingCount} bookings · {counts.subscriptionCount} subscriptions
          </p>
        </div>

        <div className="rounded-2xl border border-foreground/8 bg-[#FFFDF9] p-4">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
            Successful (DEMO)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#1E543E] tabular-nums">
            {counts.successful}
          </p>
        </div>

        <div className="rounded-2xl border border-foreground/8 bg-[#FFFDF9] p-4">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
            Failed / Cancelled (DEMO)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#8A2C1D] tabular-nums">
            {counts.failed} <span className="text-xs font-normal text-foreground-muted">failed</span>{" "}
            · {counts.cancelled}{" "}
            <span className="text-xs font-normal text-foreground-muted">cancelled</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAD389] bg-sun-soft/45 p-4">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-[#6F5512] uppercase">
            Simulated Value (DEMO)
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
            {simulatedTotalLabel}
          </p>
          <p className="mt-1 text-[10px] text-[#6F5512]">
            Not real revenue
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <form
        method="get"
        action="/admin/payments"
        className="grid gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] md:grid-cols-12"
      >
        <div className="relative md:col-span-5">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            aria-label="Search demo payments"
            placeholder="Search DEMO-ref, parent, child, centre, or UUID…"
            className="w-full rounded-full border border-foreground/15 bg-background py-2 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground-muted/70"
          />
        </div>

        <select
          name="status"
          defaultValue={status}
          aria-label="Filter by demo payment status"
          className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-medium text-foreground md:col-span-3"
        >
          {STATUS_FILTERS.map((s) => (
            <option key={s.key || "all"} value={s.key}>
              Status: {s.label}
            </option>
          ))}
        </select>

        <select
          name="kind"
          defaultValue={kind}
          aria-label="Filter by transaction type"
          className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-medium text-foreground md:col-span-2"
        >
          <option value="all">All Types</option>
          <option value="booking">Bookings</option>
          <option value="subscription">Subscriptions</option>
        </select>

        <div className="flex items-center gap-2 md:col-span-2">
          <button
            type="submit"
            className="flex-1 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
          >
            Filter
          </button>
          {hasFilters ? (
            <Link
              href="/admin/payments"
              className="rounded-full border border-foreground/15 px-3 py-2 text-xs font-medium text-foreground-muted hover:text-foreground"
            >
              Reset
            </Link>
          ) : null}
        </div>
      </form>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : payments.length === 0 ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="No demo transactions found"
          description="Demo transactions submitted by parents through Demo Checkout will appear here."
          actionLabel={hasFilters ? "Clear Filters" : undefined}
          actionHref={hasFilters ? "/admin/payments" : undefined}
        />
      ) : (
        <div className="space-y-3">
          {payments.map((p) => {
            const isBooking = Boolean(p.booking_id);
            const childName = isBooking
              ? p.booking?.child?.first_name
              : p.subscription?.child?.first_name;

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
                    {p.center?.name ?? "Centre"}
                    {childName ? ` · ${childName}` : ""}
                  </h2>
                  <p className="text-xs text-foreground-muted">
                    Parent: <strong className="text-foreground">{p.user?.full_name || "Parent"}</strong>{" "}
                    · {p.payment_method} · {formatDate(p.paid_at ?? p.created_at)}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 border-t border-foreground/8 pt-3.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                  <div className="sm:text-right">
                    <p className="font-mono text-[10px] text-foreground-muted uppercase">
                      Simulated Amount
                    </p>
                    <p className="text-lg font-bold text-foreground tabular-nums">
                      {formatCurrency(p.amount_cents, p.currency)}
                    </p>
                  </div>
                  <Link
                    href={`/admin/payments/${p.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
                  >
                    Inspect
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminPaymentsContent searchParams={searchParams} />
    </Suspense>
  );
}
