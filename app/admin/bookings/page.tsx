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
import { getAdminBookingsPageData } from "@/features/admin/queries";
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
  const centerId = typeof params.centerId === "string" ? params.centerId.trim() : "";
  const providerId = typeof params.providerId === "string" ? params.providerId.trim() : "";
  const dateFrom = typeof params.dateFrom === "string" ? params.dateFrom.trim() : "";
  const dateTo = typeof params.dateTo === "string" ? params.dateTo.trim() : "";
  const rawStatus = typeof params.status === "string" ? params.status : "";
  const statusFilter = TABS.some((t) => t.key === rawStatus)
    ? (rawStatus as "" | BookingStatus)
    : "";

  const res = await getAdminBookingsPageData({
    status: statusFilter,
    q,
    centerId,
    providerId,
    dateFrom,
    dateTo,
  });

  const buildFilterHref = (nextStatus: "" | BookingStatus) => {
    const query = new URLSearchParams();
    if (nextStatus) query.set("status", nextStatus);
    if (q) query.set("q", q);
    if (centerId) query.set("centerId", centerId);
    if (providerId) query.set("providerId", providerId);
    if (dateFrom) query.set("dateFrom", dateFrom);
    if (dateTo) query.set("dateTo", dateTo);
    return query.toString() ? `/admin/bookings?${query.toString()}` : "/admin/bookings";
  };

  const hasFilters = Boolean(q || statusFilter || centerId || providerId || dateFrom || dateTo);
  const { counts, centers, providers, bookings } = res.data;

  const statItems: Array<{ key: "" | BookingStatus; label: string; count: number; tone: string }> = [
    { key: "", label: "Total", count: counts.total, tone: "text-foreground" },
    { key: "requested", label: "Pending", count: counts.requested, tone: "text-[#6F5512]" },
    { key: "accepted", label: "Accepted", count: counts.accepted, tone: "text-[#1E543E]" },
    { key: "completed", label: "Completed", count: counts.completed, tone: "text-[#214B73]" },
    { key: "rejected", label: "Rejected", count: counts.rejected, tone: "text-[#8A2C1D]" },
    { key: "cancelled", label: "Cancelled", count: counts.cancelled, tone: "text-foreground-muted" },
  ];

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Operations"
        title="Platform"
        accentWord="Bookings"
        description="Inspect bookings across all families and centres. State transitions run through the transactional transition_booking_status RPC."
      />

      {/* Real Database Status Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {statItems.map((item) => {
          const isActive = statusFilter === item.key;
          return (
            <Link
              key={item.key || "all-stat"}
              href={buildFilterHref(item.key)}
              className={`rounded-2xl border p-4 transition ${
                isActive
                  ? "border-foreground bg-foreground text-background shadow-sm"
                  : "border-foreground/8 bg-[#FFFDF9] hover:border-foreground/20"
              }`}
            >
              <p
                className={`font-mono text-[10px] font-semibold tracking-wider uppercase ${
                  isActive ? "text-background/75" : "text-foreground-muted"
                }`}
              >
                {item.label}
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  isActive ? "text-background" : item.tone
                }`}
              >
                {item.count}
              </p>
            </Link>
          );
        })}
      </div>

      {/* Filter Bar */}
      <form
        method="get"
        action="/admin/bookings"
        className="space-y-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
      >
        {statusFilter ? <input type="hidden" name="status" value={statusFilter} /> : null}
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Search bookings"
              placeholder="Search parent, child, centre, provider, or UUID…"
              className="w-full rounded-full border border-foreground/15 bg-background py-2 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground-muted/70"
            />
          </div>

          <select
            name="centerId"
            defaultValue={centerId}
            aria-label="Filter by daycare centre"
            className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-medium text-foreground"
          >
            <option value="">All centres</option>
            {centers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.city})
              </option>
            ))}
          </select>

          <select
            name="providerId"
            defaultValue={providerId}
            aria-label="Filter by provider"
            className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-medium text-foreground"
          >
            <option value="">All providers</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.organization_name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
            >
              Apply
            </button>
            {hasFilters ? (
              <Link
                href="/admin/bookings"
                className="rounded-full border border-foreground/15 px-3.5 py-2 text-xs font-medium text-foreground-muted hover:text-foreground"
              >
                Reset
              </Link>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-foreground/6 pt-3 text-xs text-foreground-muted">
          <label className="inline-flex items-center gap-2">
            <span className="font-semibold text-foreground">From</span>
            <input
              type="date"
              name="dateFrom"
              defaultValue={dateFrom}
              className="rounded-xl border border-foreground/15 bg-background px-2.5 py-1 text-xs text-foreground"
            />
          </label>
          <label className="inline-flex items-center gap-2">
            <span className="font-semibold text-foreground">To</span>
            <input
              type="date"
              name="dateTo"
              defaultValue={dateTo}
              className="rounded-xl border border-foreground/15 bg-background px-2.5 py-1 text-xs text-foreground"
            />
          </label>
          <span className="font-mono text-[10px]">
            Showing {bookings.length} matching booking{bookings.length === 1 ? "" : "s"}
          </span>
        </div>
      </form>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title="No bookings match these filters"
          description="Parent bookings will appear here once submitted."
          actionLabel={hasFilters ? "Clear Filters" : undefined}
          actionHref={hasFilters ? "/admin/bookings" : undefined}
        />
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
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
                    #{b.id.slice(0, 8)}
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
