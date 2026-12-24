import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { DisputeDetailPanel } from "@/features/disputes/components/DisputeDetailPanel";
import { getDisputeDetailData } from "@/features/disputes/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Dispute Detail · Admin Console · Little Steps",
  description: "Admin dispute moderation, private notes, resolution status transitions, and audit logs.",
};

async function AdminDisputeDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const [, { id }] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/disputes" }),
    params,
  ]);
  const res = await getDisputeDetailData(id, "admin");
  if (res.error) return <ErrorState message={res.error} retryHref="/admin/disputes" retryLabel="Back" />;
  if (!res.data.dispute) return notFound();

  return (
    <DisputeDetailPanel
      role="admin"
      backHref="/admin/disputes"
      dispute={res.data.dispute}
      messages={res.data.messages}
      auditLogs={res.data.auditLogs}
    />
  );
}

export default function AdminDisputeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminDisputeDetailContent params={params} />
    </Suspense>
  );
}
