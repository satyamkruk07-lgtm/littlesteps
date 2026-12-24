import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { CompassIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DaycareDiscoveryResults } from "@/features/parent/components/DaycareDiscoveryResults";
import { DaycareFilters } from "@/features/parent/components/DaycareFilters";
import { requireRole } from "@/lib/auth/require-role";
import { isValidRadiusKm } from "@/lib/location/geo";
import { discoverDaycareCenters } from "@/lib/parent/queries";
import { getPublicTaxonomy } from "@/features/taxonomy/queries";
import { isValidAgeGroup } from "@/lib/parent/validation";
import { checkRateLimit } from "@/lib/security/rate-limit";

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
  const locality = typeof params.locality === "string" ? params.locality : "";
  const postalCode = typeof params.postalCode === "string" ? params.postalCode : "";
  const rawLat = typeof params.lat === "string" && params.lat !== "" ? Number(params.lat) : null;
  const rawLng = typeof params.lng === "string" && params.lng !== "" ? Number(params.lng) : null;
  const rawRadius =
    typeof params.radiusKm === "string" && params.radiusKm !== ""
      ? Number(params.radiusKm)
      : null;
  const radiusKm = isValidRadiusKm(rawRadius) ? rawRadius : null;
  const rawAge = typeof params.ageGroup === "string" ? params.ageGroup.trim().toLowerCase() : "";
  const ageGroup =
    isValidAgeGroup(rawAge) || /^[a-z0-9_-]{2,40}$/.test(rawAge) ? rawAge : "";
  const maxPriceRaw = typeof params.maxPrice === "string" ? Number(params.maxPrice) : NaN;
  const maxPrice = Number.isFinite(maxPriceRaw) && maxPriceRaw > 0 ? maxPriceRaw : null;
  const care247 = params.care247 === "1";
  const dayCare = params.dayCare === "1";
  const nightCare = params.nightCare === "1";
  const emergencyCare = params.emergencyCare === "1";
  const availableDate =
    typeof params.availableDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.availableDate)
      ? params.availableDate
      : "";
  const rawWindow = typeof params.timeWindow === "string" ? params.timeWindow : "";
  const timeWindow =
    rawWindow === "morning" ||
    rawWindow === "afternoon" ||
    rawWindow === "evening" ||
    rawWindow === "overnight"
      ? rawWindow
      : "";
  const categorySlug =
    typeof params.category === "string" ? params.category.trim().toLowerCase() : "";
  const availableOnly = params.available === "1";
  const rawSort = typeof params.sort === "string" ? params.sort : "newest";
  const sort =
    rawSort === "price_asc" ||
    rawSort === "price_desc" ||
    rawSort === "rating_desc" ||
    rawSort === "distance_asc"
      ? rawSort
      : "newest";

  const hasSearchQuery = Boolean(
    q ||
      city ||
      locality ||
      postalCode ||
      radiusKm ||
      rawLat !== null ||
      ageGroup ||
      categorySlug ||
      maxPrice ||
      care247 ||
      dayCare ||
      nightCare ||
      emergencyCare ||
      availableDate ||
      timeWindow ||
      availableOnly,
  );
  if (hasSearchQuery) {
    const rl = await checkRateLimit({ action: "search" });
    if (!rl.allowed) {
      return (
        <div>
          <ParentPageHeader
            eyebrow="Verified Directory"
            title="Discover"
            accentWord="Daycare"
            description="Search published, admin-verified childcare centers. Only real pricing plans, published reviews, and live availability slots are shown."
          />
          <ErrorState
            message={rl.message ?? "Too many search requests. Please wait a moment."}
            retryHref="/parent/daycare"
            retryLabel="Reset Search"
          />
        </div>
      );
    }
  }

  const [res, taxonomy] = await Promise.all([
    discoverDaycareCenters({
      q,
      city,
      locality,
      postalCode,
      searchLat: rawLat,
      searchLng: rawLng,
      radiusKm,
      ageGroup,
      categorySlug,
      maxPrice,
      care247,
      dayCare,
      nightCare,
      emergencyCare,
      availableDate,
      timeWindow,
      availableOnly,
      sort,
    }),
    getPublicTaxonomy(),
  ]);

  return (
    <div>
      <ParentPageHeader
        eyebrow="Verified Directory"
        title="Discover"
        accentWord="Daycare"
        description="Search published, admin-verified childcare centers by location, distance radius, and real availability."
      />

      <DaycareFilters
        cities={res.data.cities}
        categories={taxonomy.categories}
        ageGroups={taxonomy.ageGroups}
      />

      {res.error ? (
        <ErrorState message={res.error} retryHref="/parent/daycare" retryLabel="Reset Search & Retry" />
      ) : res.data.centers.length === 0 ? (
        <EmptyState
          icon={<CompassIcon className="h-6 w-6" />}
          title={
            radiusKm
              ? `No verified centers found within ${radiusKm} km`
              : "No daycare centers match your search"
          }
          description={
            hasSearchQuery
              ? "Try increasing your search radius, clearing locality/postal filters, or broadening your filters to see all published verified centers."
              : "No providers have published verified daycare centers yet. Please check back soon."
          }
          actionLabel={hasSearchQuery ? "Clear All Filters" : "Explore Caregivers"}
          actionHref={hasSearchQuery ? "/parent/daycare" : "/parent/caregivers"}
        />
      ) : (
        <DaycareDiscoveryResults
          centers={res.data.centers}
          originLabel={res.data.originLabel}
          originLat={res.data.originLat}
          originLng={res.data.originLng}
          radiusKm={radiusKm}
        />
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
