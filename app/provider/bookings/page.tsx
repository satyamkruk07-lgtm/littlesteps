import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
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
import {
  AgeGroupBadge,
  BookingStatusBadge,
  DemoPaymentStatusBadge,
} from "@/components/parent/StatusBadge";
import { getProviderBookings, getProviderCenters } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  formatCurrency,
  formatShortDate,
  formatTimeRange,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import type { BookingStatus } from "@/types/parent";

export const metadata: Metadata = {
  title: "Bookings · Provider Console · Little Steps",
  description: "Accept, reject, cancel, and complete childcare bookings across your centres.",
};

const TABS: Array<{ key: "all" | BookingStatus; label: string; href: string }> = [
  { key: "all", label: "All", href: "/provider/bookings" },
  { key: "requested", label: "Pending", href: "/provider/bookings?tab=requested" },
  { key: "accepted", label: "Accepted", href: "/provider/bookings?tab=accepted" },
  { key: "completed", label: "Completed", href: "/provider/bookings?tab=completed" },
  { key: "rejected", label: "Rejected", href: "/provider/bookings?tab=rejected" },
  { key: "cancelled", label: "Cancelled", href: "/provider/bookings?tab=cancelled" },
];

async function ProviderBookingsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["provider"], { nextPath: "/provider/bookings" }),
    searchParams,
  ]);

  const provider = ctx.providerProfile;
  const [res, centersRes] = provider
    ? await Promise.all([
        getProviderBookings(provider.id),
        getProviderCenters(provider.id),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ];
  const rawTab = typeof params.tab === "string" ? params.tab : "all";
  const activeTab = TABS.some((t) => t.key === rawTab)
    ? (rawTab as "all" | BookingStatus)
    : "all";
  const centerFilter = typeof params.center === "string" ? params.center.trim() : "";
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const qLower = q.toLowerCase();

  const filtered = res.data.filter((b) => {
    if (activeTab !== "all" && b.status !== activeTab) return false;
    if (centerFilter && b.center_id !== centerFilter) return false;
    if (qLower) {
      const hay = `${b.id} ${b.child?.first_name ?? ""} ${b.center?.name ?? ""} ${b.pricing_plan?.name ?? ""}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  return (
    <div>
      <ParentPageHeader
        eyebrow="Operations"
        title="Booking"
        accentWord="Requests"
        description="Manage incoming care requests via transactional RPC transitions. Parent phone numbers stay hidden until accepted."
      />

      {!provider ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Complete your provider profile first."
          actionLabel="Go to Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter bookings">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              const count =
                tab.key === "all"
                  ? res.data.length
                  : res.data.filter((b) => b.status === tab.key).length;
              return (
                <Link
                  key={tab.key}
                  href={(() => {
                    const qs = new URLSearchParams();
                    if (tab.key !== "all") qs.set("tab", tab.key);
                    if (centerFilter) qs.set("center", centerFilter);
                    if (q) qs.set("q", q);
                    return qs.toString() ? `/provider/bookings?${qs.toString()}` : "/provider/bookings";
                  })()}
                  role="tab"
                  aria-selected={isActive}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "border-foreground bg-foreground text-background"
                      : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 font-mono text-[10px] ${
                      isActive ? "bg-background/20 text-background" : "bg-surface text-foreground-muted"
                    }`}
                  >
                    {count}
                  </span>
                </Link>
              );
            })}
          </div>

          <form
            method="get"
            action="/provider/bookings"
            className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center"
          >
            {activeTab !== "all" ? (
              <input type="hidden" name="tab" value={activeTab} />
            ) : null}
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                aria-label="Search bookings"
                placeholder="Search child, centre, plan, or booking ID…"
                className="w-full rounded-full border border-foreground/15 bg-background py-2 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground-muted/70"
              />
            </div>
            {centersRes.data.length > 1 ? (
              <select
                name="center"
                defaultValue={centerFilter}
                aria-label="Filter by daycare centre"
                className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-medium text-foreground"
              >
                <option value="">All centres</option>
                {centersRes.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : null}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
              >
                Filter
              </button>
              {q || centerFilter || activeTab !== "all" ? (
                <Link
                  href="/provider/bookings"
                  className="rounded-full border border-foreground/15 px-3 py-2 text-xs font-medium text-foreground-muted hover:text-foreground"
                >
                  Reset
                </Link>
              ) : null}
            </div>
          </form>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="h-6 w-6" />}
              title={`No ${activeTab === "all" ? "" : activeTab + " "}bookings`}
              description="Bookings submitted by parents for your verified centres will appear here automatically."
              actionLabel="Check Availability"
              actionHref="/provider/availability"
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((b) => (
                <article
                  key={b.id}
                  className="flex flex-col gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookingStatusBadge status={b.status} />
                      {b.latest_payment ? (
                        <DemoPaymentStatusBadge status={b.latest_payment.payment_status} />
                      ) : b.booking_type === "monthly" ? (
                        <span className="rounded-full bg-lavender-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#4E3B87]">
                          Monthly Plan
                        </span>
                      ) : null}
                      <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                        {b.booking_type}
                      </span>
                      {b.child ? <AgeGroupBadge ageGroup={b.child.age_group} /> : null}
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-mono text-[10px] text-foreground-muted">
                        #{b.id.slice(0, 8)}
                      </span>
                    </div>
                    <h2 className="truncate text-base font-bold text-foreground">
                      {b.child?.first_name ?? "Child"} · {b.center?.name ?? "Centre"}
                    </h2>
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
                    <p className="text-[10px] text-foreground-muted">
                      {PAYMENT_STATUS_LABELS[b.payment_status]}
                    </p>
                    <Link
                      href={`/provider/bookings/${b.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
                    >
                      Review &amp; Act
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProviderBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderBookingsContent searchParams={searchParams} />
    </Suspense>
  );
}
