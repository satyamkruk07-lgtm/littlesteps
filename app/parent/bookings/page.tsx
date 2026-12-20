import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { PlusIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import {
  BookingsListView,
  type BookingsFilterTab,
} from "@/features/parent/components/BookingsListView";
import { requireRole } from "@/lib/auth/require-role";
import { getParentBookings } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Bookings · Parent Studio · Little Steps",
  description: "Track your upcoming, pending, accepted, cancelled, and completed childcare bookings.",
};

const ALLOWED_TABS: readonly BookingsFilterTab[] = [
  "all",
  "upcoming",
  "history",
  "requested",
  "accepted",
  "completed",
  "cancelled",
  "rejected",
];

async function BookingsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/bookings" }),
    searchParams,
  ]);
  const res = await getParentBookings(ctx.userId);
  const rawTab = typeof params.tab === "string" ? params.tab : "all";
  const activeTab: BookingsFilterTab = ALLOWED_TABS.includes(rawTab as BookingsFilterTab)
    ? (rawTab as BookingsFilterTab)
    : "all";

  return (
    <div>
      <ParentPageHeader
        eyebrow="Care Schedule"
        title="My"
        accentWord="Bookings"
        description="Monitor every childcare request in real time. New bookings are created through capacity-checked daycare detail pages."
        actions={
          <Link
            href="/parent/daycare"
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            <PlusIcon className="h-4 w-4" />
            New Booking Request
          </Link>
        }
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <BookingsListView bookings={res.data} activeTab={activeTab} />
      )}
    </div>
  );
}

export default function ParentBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <BookingsContent searchParams={searchParams} />
    </Suspense>
  );
}
