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
} from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BookingStatusBadge } from "@/components/parent/StatusBadge";
import { getProviderBookings } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  formatCurrency,
  formatShortDate,
  formatTimeRange,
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
  const res = provider ? await getProviderBookings(provider.id) : { data: [], error: null };
  const rawTab = typeof params.tab === "string" ? params.tab : "all";
  const activeTab = TABS.some((t) => t.key === rawTab)
    ? (rawTab as "all" | BookingStatus)
    : "all";

  const filtered =
    activeTab === "all"
      ? res.data
      : res.data.filter((b) => b.status === activeTab);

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
                  href={tab.href}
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
                      <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                        {b.booking_type}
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
