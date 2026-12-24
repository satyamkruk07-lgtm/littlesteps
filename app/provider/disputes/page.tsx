import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DisputesManager } from "@/features/disputes/components/DisputesManager";
import { getProviderDisputesPageData } from "@/features/disputes/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Booking Disputes · Provider Console · Little Steps",
  description: "Respond transparently to parent disputes linked strictly to your own centres.",
};

async function ProviderDisputesContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/disputes" });
  const providerId = ctx.providerProfile?.id ?? "";
  const res = providerId
    ? await getProviderDisputesPageData(providerId)
    : { data: { schemaReady: true, disputes: [] }, error: null };

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Operations"
        title="Centre"
        accentWord="Disputes"
        description="Respond to parent disputes opened against your centres. Final resolution decisions are governed solely by platform administrators."
      />
      {res.error ? <ErrorState message={res.error} /> : null}
      <DisputesManager
        role="provider"
        schemaReady={res.data.schemaReady}
        disputes={res.data.disputes}
        basePath="/provider/disputes"
      />
    </div>
  );
}

export default function ProviderDisputesPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderDisputesContent />
    </Suspense>
  );
}
