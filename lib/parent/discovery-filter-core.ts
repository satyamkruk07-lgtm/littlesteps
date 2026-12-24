import type {
  AgeGroup,
  DaycareCardModel,
  ServicePeriod,
} from "@/types/parent";

export type TimeWindowFilter = "morning" | "afternoon" | "evening" | "overnight" | "";

export interface CombinedDiscoveryFilters {
  q?: string;
  city?: string;
  locality?: string;
  postalCode?: string;
  radiusKm?: number | null;
  care247?: boolean;
  dayCare?: boolean;
  nightCare?: boolean;
  emergencyCare?: boolean;
  availableDate?: string;
  timeWindow?: TimeWindowFilter;
  ageGroup?: string;
  categorySlug?: string;
  maxPrice?: number | null;
  availableOnly?: boolean;
  sort?: "newest" | "price_asc" | "price_desc" | "rating_desc" | "distance_asc";
  limit?: number;
}

export interface SlotTimingWindow {
  starts_at: string;
  ends_at: string;
  service_period?: ServicePeriod;
}

function slotMatchesTimeWindow(
  isoStart: string,
  windowFilter: TimeWindowFilter,
): boolean {
  if (!windowFilter) return true;
  const dt = new Date(isoStart);
  if (Number.isNaN(dt.getTime())) return false;
  const hour = dt.getUTCHours();

  switch (windowFilter) {
    case "morning":
      return hour >= 6 && hour < 12;
    case "afternoon":
      return hour >= 12 && hour < 17;
    case "evening":
      return hour >= 17 && hour < 21;
    case "overnight":
      return hour >= 21 || hour < 6;
    default:
      return true;
  }
}

export function filterAndSortDiscoveryCenters(
  enriched: Array<
    DaycareCardModel & {
      open_slot_windows?: SlotTimingWindow[];
    }
  >,
  filters: CombinedDiscoveryFilters,
): DaycareCardModel[] {
  const ageMonthsLookup: Record<AgeGroup, [number, number]> = {
    infant: [0, 12],
    toddler: [12, 36],
    preschool: [36, 60],
    school_age: [60, 144],
  };

  let list = [...enriched];

  const q = filters.q?.trim().toLowerCase() ?? "";
  if (q) {
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false),
    );
  }

  if (filters.city && filters.city.trim()) {
    const cityNorm = filters.city.trim().toLowerCase();
    list = list.filter((c) => c.city.toLowerCase() === cityNorm);
  }

  if (filters.care247) {
    list = list.filter((c) => c.is_24_7);
  }

  if (filters.dayCare) {
    list = list.filter((c) => c.offers_day_care !== false);
  }

  if (filters.nightCare) {
    list = list.filter((c) => c.offers_night_care === true);
  }

  // Emergency availability must be explicitly enabled by provider (never inferred from 24x7 alone).
  if (filters.emergencyCare) {
    list = list.filter((c) => c.offers_emergency_care === true);
  }

  if (filters.categorySlug && filters.categorySlug.trim()) {
    const slug = filters.categorySlug.trim().toLowerCase();
    list = list.filter((c) =>
      c.categories?.some((cat) => cat.slug.toLowerCase() === slug),
    );
  }

  if (filters.ageGroup && filters.ageGroup.trim()) {
    const targetAgeSlug = filters.ageGroup.trim().toLowerCase();
    const isKnownBuiltIn = targetAgeSlug in ageMonthsLookup;
    const hasAssignedSlugs = list.some(
      (c) => Array.isArray(c.age_group_slugs) && c.age_group_slugs.length > 0,
    );

    if (hasAssignedSlugs || !isKnownBuiltIn) {
      list = list.filter((c) => {
        if (c.age_group_slugs?.some((s) => s.toLowerCase() === targetAgeSlug)) {
          return true;
        }
        if (isKnownBuiltIn) {
          const [minM, maxM] = ageMonthsLookup[targetAgeSlug as AgeGroup];
          return c.min_age_months <= maxM && c.max_age_months >= minM;
        }
        return false;
      });
    } else {
      const [minM, maxM] = ageMonthsLookup[targetAgeSlug as AgeGroup];
      list = list.filter(
        (c) => c.min_age_months <= maxM && c.max_age_months >= minM,
      );
    }
  }

  if (typeof filters.maxPrice === "number" && filters.maxPrice > 0) {
    const maxCents = filters.maxPrice * 100;
    list = list.filter(
      (c) => c.min_price_cents !== null && c.min_price_cents <= maxCents,
    );
  }

  if (filters.availableOnly) {
    list = list.filter((c) => c.upcoming_open_slots > 0);
  }

  if (filters.availableDate || filters.timeWindow) {
    const targetDate = filters.availableDate?.trim() || "";
    const targetWindow = filters.timeWindow || "";
    list = list.filter((c) => {
      const windows = c.open_slot_windows ?? [];
      if (windows.length === 0) return false;
      return windows.some((w) => {
        const dateOk = !targetDate || w.starts_at.slice(0, 10) === targetDate;
        const winOk = !targetWindow || slotMatchesTimeWindow(w.starts_at, targetWindow);
        return dateOk && winOk;
      });
    });
  }

  switch (filters.sort) {
    case "price_asc":
      list.sort(
        (a, b) =>
          (a.min_price_cents ?? Number.MAX_SAFE_INTEGER) -
          (b.min_price_cents ?? Number.MAX_SAFE_INTEGER),
      );
      break;
    case "price_desc":
      list.sort(
        (a, b) => (b.min_price_cents ?? -1) - (a.min_price_cents ?? -1),
      );
      break;
    case "rating_desc":
      list.sort(
        (a, b) =>
          (b.avg_rating ?? -1) - (a.avg_rating ?? -1) ||
          b.review_count - a.review_count,
      );
      break;
    case "distance_asc":
      list.sort(
        (a, b) =>
          (a.approximate_km ?? Number.MAX_SAFE_INTEGER) -
          (b.approximate_km ?? Number.MAX_SAFE_INTEGER),
      );
      break;
    default:
      break;
  }

  if (filters.limit && filters.limit > 0) {
    list = list.slice(0, filters.limit);
  }

  return list.map((item) => {
    const clean = { ...item };
    delete clean.open_slot_windows;
    return clean;
  });
}
