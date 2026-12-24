import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { DisputeDetailPanel } from "@/features/disputes/components/DisputeDetailPanel";
import { getDisputeDetailData } from "@/features/disputes/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Dispute Case · Provider Console · Little Steps",
  description: "Respond to parent booking dispute.",
};

async function ProviderDisputeDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [, { id }] = await Promise.all([
    requireRole(["provider"], { nextPath: "/provider/disputes" }),
    params,
  ]);
  const res = await getDisputeDetailData(id, "provider");
  if (res.error) return <ErrorState message={res.error} retryHref="/provider/disputes" retryLabel="Back" />;
  if (!res.data.dispute) return notFound();

  return (
    <DisputeDetailPanel
      role="provider"
      backHref="/provider/disputes"
      dispute={res.data.dispute}
      messages={res.data.messages}
    />
  );
}

export default function ProviderDisputeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderDisputeDetailContent params={params} />
    </Suspense>
  );
}
