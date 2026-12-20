import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ClockIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AvailabilityCalendarManager } from "@/features/provider/components/AvailabilityCalendarManager";
import { getProviderAvailabilityPageData } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Availability Calendar · Provider Console · Little Steps",
  description: "Schedule hourly and daily capacity slots across your daycare centres.",
};

async function AvailabilityContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/availability" });
  const provider = ctx.providerProfile;
  const res = provider
    ? await getProviderAvailabilityPageData(provider.id)
    : { data: { slots: [], centers: [] }, error: null };

  return (
    <div>
      <ParentPageHeader
        eyebrow="Capacity Scheduling"
        title="Availability"
        accentWord="Calendar"
        description="Manage bookable hourly and daily windows. Slots with active bookings remain locked from time changes to protect families."
      />

      {!provider ? (
        <EmptyState
          icon={<ClockIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Complete your provider profile before managing availability."
          actionLabel="Go to Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <AvailabilityCalendarManager
          slots={res.data.slots}
          centers={res.data.centers}
        />
      )}
    </div>
  );
}

export default function ProviderAvailabilityPage() {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <AvailabilityContent />
    </Suspense>
  );
}
