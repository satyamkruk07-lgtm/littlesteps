import type { Metadata } from "next";
import { Suspense } from "react";
import { CaregiverCard } from "@/components/parent/CaregiverCard";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { UsersIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { CaregiverFilters } from "@/features/parent/components/CaregiverFilters";
import { requireRole } from "@/lib/auth/require-role";
import { discoverCaregivers } from "@/lib/parent/queries";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const metadata: Metadata = {
  title: "Caregivers · Parent Studio · Little Steps",
  description:
    "Explore active caregivers associated with verified, published Little Steps daycare centers.",
};

async function CaregiversContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(["parent"], { nextPath: "/parent/caregivers" });
  const params = await searchParams;

  const q = typeof params.q === "string" ? params.q : "";
  const city = typeof params.city === "string" ? params.city : "";
  const language = typeof params.language === "string" ? params.language : "";
  const minExpRaw = typeof params.minExp === "string" ? Number(params.minExp) : NaN;
  const minExperience = Number.isFinite(minExpRaw) && minExpRaw > 0 ? minExpRaw : null;
  const backgroundCheckedOnly = params.bgChecked === "1";

  const hasFilters = Boolean(q || city || language || minExperience || backgroundCheckedOnly);

  if (hasFilters) {
    const rl = await checkRateLimit({ action: "search" });
    if (!rl.allowed) {
      return (
        <div>
          <ParentPageHeader
            eyebrow="Verified Care Teams"
            title="Explore"
            accentWord="Caregivers"
            description="Meet active staff members working at published, admin-verified centers. Private documents and personal contact details are never exposed."
          />
          <ErrorState
            message={rl.message ?? "Too many search requests. Please wait a moment."}
            retryHref="/parent/caregivers"
            retryLabel="Reset Search"
          />
        </div>
      );
    }
  }

  const res = await discoverCaregivers({
    q,
    city,
    language,
    minExperience,
    backgroundCheckedOnly,
  });

  return (
    <div>
      <ParentPageHeader
        eyebrow="Verified Care Teams"
        title="Explore"
        accentWord="Caregivers"
        description="Meet active staff members working at published, admin-verified centers. Private documents and personal contact details are never exposed."
      />

      <CaregiverFilters cities={res.data.cities} languages={res.data.languages} />

      {res.error ? (
        <ErrorState message={res.error} retryHref="/parent/caregivers" retryLabel="Reload Caregivers" />
      ) : res.data.caregivers.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-6 w-6" />}
          title="No caregivers found"
          description={
            hasFilters
              ? "Try relaxing your filters to browse all active caregivers from verified centers."
              : "Active caregiver profiles will appear here once verified centers publish their staff."
          }
          actionLabel={hasFilters ? "Clear Filters" : "Discover Daycare"}
          actionHref={hasFilters ? "/parent/caregivers" : "/parent/daycare"}
        />
      ) : (
        <>
          <p className="mb-4 font-mono text-xs text-foreground-muted">
            Showing <strong className="text-foreground">{res.data.caregivers.length}</strong>{" "}
            active caregiver{res.data.caregivers.length === 1 ? "" : "s"}
          </p>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {res.data.caregivers.map((cg) => (
              <CaregiverCard key={cg.id} caregiver={cg} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function ParentCaregiversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <CaregiversContent searchParams={searchParams} />
    </Suspense>
  );
}
