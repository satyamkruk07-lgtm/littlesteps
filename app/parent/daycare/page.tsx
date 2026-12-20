import type { Metadata } from "next";
import { Suspense } from "react";
import { DaycareCard } from "@/components/parent/DaycareCard";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { CompassIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DaycareFilters } from "@/features/parent/components/DaycareFilters";
import { requireRole } from "@/lib/auth/require-role";
import { discoverDaycareCenters } from "@/lib/parent/queries";
import { isValidAgeGroup } from "@/lib/parent/validation";
import type { AgeGroup } from "@/types/parent";

export const metadata: Metadata = {
  title: "Discover Daycare · Parent Studio · Little Steps",
  description:
    "Browse admin-verified, published daycare centers with real pricing plans and live slot availability.",
};

async function DaycareDiscoveryContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(["parent"], { nextPath: "/parent/daycare" });
  const params = await searchParams;

  const q = typeof params.q === "string" ? params.q : "";
  const city = typeof params.city === "string" ? params.city : "";
  const rawAge = typeof params.ageGroup === "string" ? params.ageGroup : "";
  const ageGroup: AgeGroup | "" = isValidAgeGroup(rawAge) ? rawAge : "";
  const maxPriceRaw = typeof params.maxPrice === "string" ? Number(params.maxPrice) : NaN;
  const maxPrice = Number.isFinite(maxPriceRaw) && maxPriceRaw > 0 ? maxPriceRaw : null;
  const care247 = params.care247 === "1";
  const availableOnly = params.available === "1";
  const rawSort = typeof params.sort === "string" ? params.sort : "newest";
  const sort =
    rawSort === "price_asc" || rawSort === "price_desc" || rawSort === "rating_desc"
      ? rawSort
      : "newest";

  const res = await discoverDaycareCenters({
    q,
    city,
    ageGroup,
    maxPrice,
    care247,
    availableOnly,
    sort,
  });

  return (
    <div>
      <ParentPageHeader
        eyebrow="Verified Directory"
        title="Discover"
        accentWord="Daycare"
        description="Search published, admin-verified childcare centers. Only real pricing plans, published reviews, and live availability slots are shown."
      />

      <DaycareFilters cities={res.data.cities} />

      {res.error ? (
        <ErrorState message={res.error} retryHref="/parent/daycare" retryLabel="Reload Directory" />
      ) : res.data.centers.length === 0 ? (
        <EmptyState
          icon={<CompassIcon className="h-6 w-6" />}
          title="No daycare centers match your search"
          description={
            q || city || ageGroup || maxPrice || care247 || availableOnly
              ? "Try broadening your filters or clearing the search term to see all published verified centers."
              : "No providers have published verified daycare centers yet. Please check back soon."
          }
          actionLabel={
            q || city || ageGroup || maxPrice || care247 || availableOnly
              ? "Clear All Filters"
              : "Explore Caregivers"
          }
          actionHref={
            q || city || ageGroup || maxPrice || care247 || availableOnly
              ? "/parent/daycare"
              : "/parent/caregivers"
          }
        />
      ) : (
        <>
          <p className="mb-4 font-mono text-xs text-foreground-muted">
            Showing <strong className="text-foreground">{res.data.centers.length}</strong>{" "}
            verified center{res.data.centers.length === 1 ? "" : "s"}
          </p>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {res.data.centers.map((center) => (
              <DaycareCard key={center.id} center={center} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function ParentDaycarePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <DaycareDiscoveryContent searchParams={searchParams} />
    </Suspense>
  );
}
