import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BookingsListView } from "@/features/parent/components/BookingsListView";
import { requireRole } from "@/lib/auth/require-role";
import { getParentBookings } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Booking History · Parent Studio · Little Steps",
  description: "Review completed, cancelled, rejected, and past childcare bookings.",
};

async function HistoryContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent/bookings/history" });
  const res = await getParentBookings(ctx.userId);

  return (
    <div>
      <ParentPageHeader
        eyebrow="Care Archive"
        title="Booking"
        accentWord="History"
        description="Review past, completed, cancelled, and rejected requests across your family account."
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <BookingsListView bookings={res.data} activeTab="history" />
      )}
    </div>
  );
}

export default function ParentBookingsHistoryPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <HistoryContent />
    </Suspense>
  );
}
