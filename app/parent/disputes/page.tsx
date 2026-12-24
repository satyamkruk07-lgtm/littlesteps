import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DisputesManager } from "@/features/disputes/components/DisputesManager";
import { getParentDisputesPageData } from "@/features/disputes/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Booking Disputes · Parent Studio · Little Steps",
  description: "Open and track support or safety disputes strictly against your own bookings.",
};

async function ParentDisputesContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent/disputes" });
  const res = await getParentDisputesPageData(ctx.userId);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Support & Safety"
        title="Booking"
        accentWord="Disputes"
        description="Raise structured concerns against your own bookings, follow centre responses, and view administrator resolutions."
      />
      {res.error ? <ErrorState message={res.error} /> : null}
      <DisputesManager
        role="parent"
        schemaReady={res.data.schemaReady}
        disputes={res.data.disputes}
        eligibleBookings={res.data.eligibleBookings}
        basePath="/parent/disputes"
      />
    </div>
  );
}

export default function ParentDisputesPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ParentDisputesContent />
    </Suspense>
  );
}
