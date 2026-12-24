import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { DisputeDetailPanel } from "@/features/disputes/components/DisputeDetailPanel";
import { getDisputeDetailData } from "@/features/disputes/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Dispute Case · Parent Studio · Little Steps",
  description: "Track dispute communication and administrator resolution updates.",
};

async function ParentDisputeDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [, { id }] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/disputes" }),
    params,
  ]);
  const res = await getDisputeDetailData(id, "parent");
  if (res.error) return <ErrorState message={res.error} retryHref="/parent/disputes" retryLabel="Back" />;
  if (!res.data.dispute) return notFound();

  return (
    <DisputeDetailPanel
      role="parent"
      backHref="/parent/disputes"
      dispute={res.data.dispute}
      messages={res.data.messages}
    />
  );
}

export default function ParentDisputeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ParentDisputeDetailContent params={params} />
    </Suspense>
  );
}
