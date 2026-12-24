import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { CenterForm } from "@/features/provider/components/CenterForm";
import { getProviderCenterById } from "@/features/provider/queries";
import { ProviderCenterTaxonomyCard } from "@/features/taxonomy/components/ProviderCenterTaxonomyCard";
import { getProviderCenterTaxonomy } from "@/features/taxonomy/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Manage Daycare Centre · Provider Console · Little Steps",
  description: "Edit daycare centre details, capacity, and publication status.",
};

async function EditCentreContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [ctx, routeParams] = await Promise.all([
    requireRole(["provider"], { nextPath: "/provider/daycare-centres" }),
    params,
  ]);

  const provider = ctx.providerProfile;
  if (!provider) notFound();

  const [res, taxData] = await Promise.all([
    getProviderCenterById(routeParams.id, provider.id),
    getProviderCenterTaxonomy(routeParams.id),
  ]);
  if (res.error) return <ErrorState message={res.error} retryHref="/provider/daycare-centres" />;
  if (!res.data) notFound();

  return (
    <div className="space-y-6">
      <Link
        href="/provider/daycare-centres"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to Daycare Centres
      </Link>

      <ParentPageHeader
        eyebrow="Facility Configuration"
        title={res.data.name}
        description="Update permitted centre details. Capacity cannot drop below existing slot capacities or reserved occupancy."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <VerificationBadge status={provider.verification_status} />
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                res.data.is_published
                  ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                  : "border-[#E9C98E] bg-sun-soft text-[#6D4E10]"
              }`}
            >
              {res.data.is_published ? "Published" : "Private Draft"}
            </span>
          </div>
        }
      />

      <CenterForm
        mode="edit"
        providerVerificationStatus={provider.verification_status}
        initialCenter={res.data}
      />

      <ProviderCenterTaxonomyCard
        centerId={res.data.id}
        schemaReady={taxData.schemaReady}
        categories={taxData.categories}
        ageGroups={taxData.ageGroups}
        selectedCategoryIds={taxData.selectedCategoryIds}
        selectedAgeGroupIds={taxData.selectedAgeGroupIds}
      />
    </div>
  );
}

export default function ProviderEditCentrePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <EditCentreContent params={params} />
    </Suspense>
  );
}
