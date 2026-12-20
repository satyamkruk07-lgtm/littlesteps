import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowRightIcon,
  CalendarIcon,
  ClockIcon,
  SearchIcon,
} from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BookingStatusBadge } from "@/components/parent/StatusBadge";
import { getAdminBookingsList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  formatCurrency,
  formatShortDate,
  formatTimeRange,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import type { BookingStatus } from "@/types/parent";

export const metadata: Metadata = {
  title: "Bookings · Admin Console · Little Steps",
  description: "Monitor and moderate childcare bookings across all centres.",
};

const TABS: Array<{ key: "" | BookingStatus; label: string }> = [
  { key: "", label: "All" },
  { key: "requested", label: "Pending" },
  { key: "accepted", label: "Accepted" },
  { key: "completed", label: "Completed" },
  { key: "rejected", label: "Rejected" },
  { key: "cancelled", label: "Cancelled" },
];

async function AdminBookingsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/bookings" }),
    searchParams,
  ]);

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const rawStatus = typeof params.status === "string" ? params.status : "";
  const statusFilter = TABS.some((t) => t.key === rawStatus)
    ? (rawStatus as "" | BookingStatus)
    : "";

  const res = await getAdminBookingsList({ status: statusFilter, q });

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Operations"
        title="Platform"
        accentWord="Bookings"
        description="Inspect bookings across all families and centres. State transitions run through the transactional transition_booking_status RPC."
      />

      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter bookings by status">
          {TABS.map((tab) => {
            const isActive = statusFilter === tab.key;
            const query = new URLSearchParams();
            if (tab.key) query.set("status", tab.key);
            if (q) query.set("q", q);
            const href = query.toString() ? `/admin/bookings?${query.toString()}` : "/admin/bookings";
            return (
              <Link
                key={tab.key || "all"}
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

        <form
          method="get"
          action="/admin/bookings"
          className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center"
        >
          {statusFilter ? <input type="hidden" name="status" value={statusFilter} /> : null}
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search parent, child, centre, or booking UUID…"
              className="w-full rounded-full border border-foreground/15 bg-background py-2 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground-muted/70"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
            >
              Search
            </button>
            {q || statusFilter ? (
              <Link
                href="/admin/bookings"
                className="rounded-full border border-foreground/15 px-3.5 py-2 text-xs font-medium text-foreground-muted hover:text-foreground"
              >
                Reset
              </Link>
            ) : null}
          </div>
        </form>
      </div>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title="No bookings match these filters"
          description="Parent bookings will appear here once submitted."
          actionLabel={q || statusFilter ? "Clear Filters" : undefined}
          actionHref={q || statusFilter ? "/admin/bookings" : undefined}
        />
      ) : (
        <div className="space-y-3">
          {res.data.map((b) => (
            <article
              key={b.id}
              className="flex flex-col gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BookingStatusBadge status={b.status} />
                  <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                    {b.booking_type}
                  </span>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-mono text-[10px] text-foreground-muted">
                    {PAYMENT_STATUS_LABELS[b.payment_status]}
                  </span>
                </div>
                <h2 className="truncate text-base font-bold text-foreground">
                  {b.child?.first_name ?? "Child"} · {b.center?.name ?? "Centre"}
                </h2>
                <p className="text-xs text-foreground-muted">
                  Parent: <strong className="text-foreground">{b.parent?.full_name || "Parent"}</strong>
                  {b.center?.provider ? ` · ${b.center.provider.organization_name}` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarIcon className="h-3.5 w-3.5 text-peach-accent" />
                    {formatShortDate(b.starts_at)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ClockIcon className="h-3.5 w-3.5 text-sky-accent" />
                    {formatTimeRange(b.starts_at, b.ends_at)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-foreground/8 pt-3.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                <p className="text-base font-bold text-foreground tabular-nums">
                  {formatCurrency(b.total_price_cents, b.currency)}
                </p>
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
                >
                  Inspect
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminBookingsContent searchParams={searchParams} />
    </Suspense>
  );
}
