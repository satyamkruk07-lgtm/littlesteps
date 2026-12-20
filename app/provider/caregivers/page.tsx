import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { UsersIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { CaregiversManager } from "@/features/provider/components/CaregiversManager";
import { getProviderCaregiversPageData } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Caregivers · Provider Console · Little Steps",
  description: "Manage caregiver profiles associated with your daycare centres.",
};

async function CaregiversContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/caregivers" });
  const provider = ctx.providerProfile;
  const res = provider
    ? await getProviderCaregiversPageData(provider.id)
    : { data: { caregivers: [], centers: [] }, error: null };

  return (
    <div>
      <ParentPageHeader
        eyebrow="Staff Directory"
        title="Manage"
        accentWord="Caregivers"
        description="Add and update staff assigned to your centres. Background-check badges are verified and managed exclusively by administrators."
      />

      {!provider ? (
        <EmptyState
          icon={<UsersIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Complete your provider profile before managing caregivers."
          actionLabel="Go to Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <CaregiversManager caregivers={res.data.caregivers} centers={res.data.centers} />
      )}
    </div>
  );
}

export default function ProviderCaregiversPage() {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <CaregiversContent />
    </Suspense>
  );
}
