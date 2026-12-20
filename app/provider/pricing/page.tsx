import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DollarIcon } from "@/components/provider/ProviderIcons";
import { PricingPlansManager } from "@/features/provider/components/PricingPlansManager";
import { getProviderPricingPageData } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Pricing Plans · Provider Console · Little Steps",
  description: "Configure hourly, daily, and monthly pricing plans for your daycare centres.",
};

async function PricingContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/pricing" });
  const provider = ctx.providerProfile;
  const res = provider
    ? await getProviderPricingPageData(provider.id)
    : { data: { plans: [], centers: [] }, error: null };

  return (
    <div>
      <ParentPageHeader
        eyebrow="Rate Cards"
        title="Pricing"
        accentWord="Plans"
        description="Configure hourly, daily, and monthly rates per centre. Referenced plans remain protected from structural edits."
      />

      {!provider ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Complete your provider profile before creating pricing plans."
          actionLabel="Go to Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <PricingPlansManager plans={res.data.plans} centers={res.data.centers} />
      )}
    </div>
  );
}

export default function ProviderPricingPage() {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <PricingContent />
    </Suspense>
  );
}
