import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { PlusIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BookingsListView } from "@/features/parent/components/BookingsListView";
import { requireRole } from "@/lib/auth/require-role";
import { getParentBookings } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Upcoming Bookings · Parent Studio · Little Steps",
  description: "View upcoming requested and accepted childcare bookings.",
};

async function UpcomingContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent/bookings/upcoming" });
  const res = await getParentBookings(ctx.userId);

  return (
    <div>
      <ParentPageHeader
        eyebrow="Care Schedule"
        title="Upcoming"
        accentWord="Bookings"
        description="Pending and accepted sessions scheduled for your children."
        actions={
          <Link
            href="/parent/daycare"
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            <PlusIcon className="h-4 w-4" />
            New Booking
          </Link>
        }
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <BookingsListView bookings={res.data} activeTab="upcoming" />
      )}
    </div>
  );
}

export default function ParentUpcomingBookingsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <UpcomingContent />
    </Suspense>
  );
}
