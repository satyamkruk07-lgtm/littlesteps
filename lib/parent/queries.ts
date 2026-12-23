import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  AgeGroup,
  AvailabilitySlotRecord,
  BookingListItem,
  CaregiverCardModel,
  CaregiverDetailData,
  CaregiverRecord,
  ChildRecord,
  DaycareCardModel,
  DaycareCenterSummary,
  DaycareDetailData,
  DemoPaymentSummary,
  EligibleReviewBooking,
  NotificationRecord,
  ParentOverviewData,
  ParentPaymentListItem,
  ParentReviewRecord,
  PricingPlanRecord,
  PublicReviewRecord,
  QueryResult,
  SubscriptionListItem,
} from "@/types/parent";
import { isValidAgeGroup, isValidUuid } from "@/lib/parent/validation";

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

const CENTER_SUMMARY_COLUMNS =
  "id, provider_id, name, slug, description, address_line1, address_line2, city, state, postal_code, country, is_24_7, min_age_months, max_age_months, total_capacity, is_published, contact_phone, contact_email, created_at, updated_at";

const BOOKING_SELECT = `
  id, parent_id, child_id, center_id, slot_id, pricing_plan_id, subscription_id,
  booking_type, status, payment_status, post_completion_contact_authorized,
  starts_at, ends_at, total_price_cents, currency, parent_notes, provider_notes,
  status_changed_at, created_at, updated_at,
  child:children(id, first_name, age_group),
  center:daycare_centers(id, name, city, state, address_line1, is_24_7),
  pricing_plan:pricing_plans(id, name, billing_unit)
`;

const SUBSCRIPTION_SELECT = `
  id, parent_id, child_id, center_id, pricing_plan_id, status, payment_status,
  monthly_price_cents, currency, current_period_start, current_period_end,
  approved_at, approval_notes, cancelled_at, cancellation_reason, created_at, updated_at,
  child:children(id, first_name, age_group),
  center:daycare_centers(id, name, city, state),
  pricing_plan:pricing_plans(id, name, included_hours_per_month)
`;

function normalizeBookingRow(row: Record<string, unknown>): BookingListItem {
  return {
    ...(row as unknown as Omit<BookingListItem, "child" | "center" | "pricing_plan">),
    child: unwrapRelation(row.child as BookingListItem["child"] | BookingListItem["child"][]),
    center: unwrapRelation(row.center as BookingListItem["center"] | BookingListItem["center"][]),
    pricing_plan: unwrapRelation(
      row.pricing_plan as BookingListItem["pricing_plan"] | BookingListItem["pricing_plan"][],
    ),
  };
}

function normalizeSubscriptionRow(row: Record<string, unknown>): SubscriptionListItem {
  return {
    ...(row as unknown as Omit<SubscriptionListItem, "child" | "center" | "pricing_plan">),
    child: unwrapRelation(
      row.child as SubscriptionListItem["child"] | SubscriptionListItem["child"][],
    ),
    center: unwrapRelation(
      row.center as SubscriptionListItem["center"] | SubscriptionListItem["center"][],
    ),
    pricing_plan: unwrapRelation(
      row.pricing_plan as
        | SubscriptionListItem["pricing_plan"]
        | SubscriptionListItem["pricing_plan"][],
    ),
  };
}

const PAYMENT_SELECT = `
  id, user_id, center_id, booking_id, subscription_id, amount_cents, currency,
  payment_provider, payment_mode, payment_method, payment_status,
  transaction_reference, failure_reason, paid_at, created_at, updated_at,
  center:daycare_centers(id, name, city, state),
  booking:bookings(
    id, status, booking_type, starts_at, ends_at,
    child:children(first_name, age_group),
    pricing_plan:pricing_plans(name)
  ),
  subscription:subscriptions(
    id, status, current_period_start, current_period_end,
    child:children(first_name, age_group),
    pricing_plan:pricing_plans(name, included_hours_per_month)
  )
`;

function normalizeParentPaymentRow(row: Record<string, unknown>): ParentPaymentListItem {
  const rawBooking = unwrapRelation(
    row.booking as Record<string, unknown> | Record<string, unknown>[] | null,
  );
  const rawSub = unwrapRelation(
    row.subscription as Record<string, unknown> | Record<string, unknown>[] | null,
  );

  return {
    ...(row as unknown as Omit<
      ParentPaymentListItem,
      "center" | "booking" | "subscription"
    >),
    center: unwrapRelation(
      row.center as ParentPaymentListItem["center"] | ParentPaymentListItem["center"][],
    ),
    booking: rawBooking
      ? {
          id: String(rawBooking.id),
          status: rawBooking.status as BookingListItem["status"],
          booking_type: rawBooking.booking_type as BookingListItem["booking_type"],
          starts_at: String(rawBooking.starts_at),
          ends_at: String(rawBooking.ends_at),
          child: unwrapRelation(
            rawBooking.child as
              | NonNullable<ParentPaymentListItem["booking"]>["child"]
              | NonNullable<ParentPaymentListItem["booking"]>["child"][],
          ),
          pricing_plan: unwrapRelation(
            rawBooking.pricing_plan as
              | NonNullable<ParentPaymentListItem["booking"]>["pricing_plan"]
              | NonNullable<ParentPaymentListItem["booking"]>["pricing_plan"][],
          ),
        }
      : null,
    subscription: rawSub
      ? {
          id: String(rawSub.id),
          status: rawSub.status as SubscriptionListItem["status"],
          current_period_start: String(rawSub.current_period_start),
          current_period_end: String(rawSub.current_period_end),
          child: unwrapRelation(
            rawSub.child as
              | NonNullable<ParentPaymentListItem["subscription"]>["child"]
              | NonNullable<ParentPaymentListItem["subscription"]>["child"][],
          ),
          pricing_plan: unwrapRelation(
            rawSub.pricing_plan as
              | NonNullable<ParentPaymentListItem["subscription"]>["pricing_plan"]
              | NonNullable<ParentPaymentListItem["subscription"]>["pricing_plan"][],
          ),
        }
      : null,
  };
}

async function fetchParentLatestPaymentMaps(parentId: string): Promise<{
  byBookingId: Map<string, DemoPaymentSummary>;
  bySubscriptionId: Map<string, DemoPaymentSummary>;
}> {
  const byBookingId = new Map<string, DemoPaymentSummary>();
  const bySubscriptionId = new Map<string, DemoPaymentSummary>();

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(
      "id, booking_id, subscription_id, payment_status, payment_mode, transaction_reference, amount_cents, currency, paid_at, created_at",
    )
    .eq("user_id", parentId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error || !data) {
    return { byBookingId, bySubscriptionId };
  }

  for (const row of data) {
    const summary: DemoPaymentSummary = {
      id: String(row.id),
      payment_status: row.payment_status,
      payment_mode: "demo",
      transaction_reference: String(row.transaction_reference),
      amount_cents: Number(row.amount_cents),
      currency: String(row.currency),
      paid_at: row.paid_at ? String(row.paid_at) : null,
      created_at: String(row.created_at),
    };

    if (row.booking_id) {
      const existing = byBookingId.get(row.booking_id);
      if (!existing || (existing.payment_status !== "successful" && summary.payment_status === "successful")) {
        byBookingId.set(row.booking_id, summary);
      }
    }
    if (row.subscription_id) {
      const existing = bySubscriptionId.get(row.subscription_id);
      if (!existing || (existing.payment_status !== "successful" && summary.payment_status === "successful")) {
        bySubscriptionId.set(row.subscription_id, summary);
      }
    }
  }

  return { byBookingId, bySubscriptionId };
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_read", false);

  if (error || typeof count !== "number") return 0;
  return count;
}

export async function getParentOverviewData(
  parentId: string,
): Promise<QueryResult<ParentOverviewData>> {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [
    childrenCountRes,
    upcomingCountRes,
    activeSubsCountRes,
    pendingCountRes,
    unreadNotifsCountRes,
    childrenPreviewRes,
    upcomingBookingsRes,
    recommendedRes,
  ] = await Promise.all([
    supabase
      .from("children")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", parentId),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", parentId)
      .in("status", ["requested", "accepted"])
      .gte("ends_at", nowIso),
    supabase
      .from("subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", parentId)
      .eq("status", "active"),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", parentId)
      .eq("status", "requested"),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", parentId)
      .eq("is_read", false),
    supabase
      .from("children")
      .select("id, parent_id, first_name, age_group, created_at, updated_at")
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("parent_id", parentId)
      .in("status", ["requested", "accepted"])
      .gte("ends_at", nowIso)
      .order("starts_at", { ascending: true })
      .limit(4),
    discoverDaycareCenters({ limit: 3, sort: "newest" }),
  ]);

  const firstError =
    childrenCountRes.error ??
    upcomingCountRes.error ??
    activeSubsCountRes.error ??
    pendingCountRes.error ??
    unreadNotifsCountRes.error ??
    childrenPreviewRes.error ??
    upcomingBookingsRes.error;

  return {
    data: {
      stats: {
        childrenCount: childrenCountRes.count ?? 0,
        upcomingBookingsCount: upcomingCountRes.count ?? 0,
        activeSubscriptionsCount: activeSubsCountRes.count ?? 0,
        pendingRequestsCount: pendingCountRes.count ?? 0,
        unreadNotificationsCount: unreadNotifsCountRes.count ?? 0,
      },
      childrenPreview: (childrenPreviewRes.data ?? []) as ChildRecord[],
      upcomingBookings: ((upcomingBookingsRes.data ?? []) as unknown as Record<string, unknown>[]).map(
        normalizeBookingRow,
      ),
      recommendedCenters: recommendedRes.data.centers,
    },
    error: firstError
      ? "Some dashboard information could not be loaded right now. Please refresh to try again."
      : recommendedRes.error,
  };
}

export async function getParentChildren(
  parentId: string,
): Promise<QueryResult<ChildRecord[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("children")
    .select("id, parent_id, first_name, age_group, created_at, updated_at")
    .eq("parent_id", parentId)
    .order("created_at", { ascending: false });

  if (error) {
    return {
      data: [],
      error: "Unable to load child profiles right now. Please try again.",
    };
  }

  return { data: (data ?? []) as ChildRecord[], error: null };
}

export interface DaycareFilterParams {
  q?: string;
  city?: string;
  care247?: boolean;
  ageGroup?: AgeGroup | "";
  maxPrice?: number | null;
  availableOnly?: boolean;
  sort?: "newest" | "price_asc" | "price_desc" | "rating_desc";
  limit?: number;
}

export interface DaycareDiscoveryResult {
  centers: DaycareCardModel[];
  cities: string[];
}

export async function discoverDaycareCenters(
  filters: DaycareFilterParams = {},
): Promise<QueryResult<DaycareDiscoveryResult>> {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  // RLS enforces `is_published = true AND is_provider_verified(provider_id)`.
  const { data: rawCenters, error: centersError } = await supabase
    .from("daycare_centers")
    .select(CENTER_SUMMARY_COLUMNS)
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .limit(100);

  if (centersError) {
    return {
      data: { centers: [], cities: [] },
      error: "Unable to load verified daycare centers right now. Please try again.",
    };
  }

  const baseCenters = (rawCenters ?? []) as DaycareCenterSummary[];
  const cities = Array.from(new Set(baseCenters.map((c) => c.city))).sort((a, b) =>
    a.localeCompare(b),
  );

  if (baseCenters.length === 0) {
    return { data: { centers: [], cities }, error: null };
  }

  const centerIds = baseCenters.map((c) => c.id);

  const [plansRes, reviewsRes, slotsRes] = await Promise.all([
    supabase
      .from("pricing_plans")
      .select("id, center_id, billing_unit, price_cents, currency, age_group, is_active")
      .in("center_id", centerIds)
      .eq("is_active", true),
    supabase
      .from("reviews")
      .select("center_id, rating")
      .in("center_id", centerIds)
      .eq("is_published", true),
    supabase
      .from("availability_slots")
      .select("center_id, capacity, booked_count")
      .in("center_id", centerIds)
      .eq("is_active", true)
      .gte("starts_at", nowIso),
  ]);

  const plansByCenter = new Map<string, Array<{ price_cents: number; currency: string; billing_unit: PricingPlanRecord["billing_unit"]; age_group: AgeGroup | null }>>();
  for (const plan of plansRes.data ?? []) {
    const list = plansByCenter.get(plan.center_id) ?? [];
    list.push({
      price_cents: plan.price_cents,
      currency: plan.currency,
      billing_unit: plan.billing_unit,
      age_group: plan.age_group,
    });
    plansByCenter.set(plan.center_id, list);
  }

  const ratingsByCenter = new Map<string, { sum: number; count: number }>();
  for (const rev of reviewsRes.data ?? []) {
    const cur = ratingsByCenter.get(rev.center_id) ?? { sum: 0, count: 0 };
    cur.sum += rev.rating;
    cur.count += 1;
    ratingsByCenter.set(rev.center_id, cur);
  }

  const openSlotsByCenter = new Map<string, number>();
  for (const slot of slotsRes.data ?? []) {
    if (slot.booked_count < slot.capacity) {
      openSlotsByCenter.set(
        slot.center_id,
        (openSlotsByCenter.get(slot.center_id) ?? 0) + 1,
      );
    }
  }

  const ageMonthsLookup: Record<AgeGroup, [number, number]> = {
    infant: [0, 12],
    toddler: [12, 36],
    preschool: [36, 60],
    school_age: [60, 144],
  };

  let enriched: DaycareCardModel[] = baseCenters.map((center) => {
    const centerPlans = plansByCenter.get(center.id) ?? [];
    const sortedPlans = [...centerPlans].sort((a, b) => a.price_cents - b.price_cents);
    const lowest = sortedPlans[0] ?? null;
    const ratingStats = ratingsByCenter.get(center.id);

    return {
      ...center,
      min_price_cents: lowest ? lowest.price_cents : null,
      min_price_currency: lowest ? lowest.currency : "USD",
      min_price_unit: lowest ? lowest.billing_unit : null,
      avg_rating: ratingStats ? Math.round((ratingStats.sum / ratingStats.count) * 10) / 10 : null,
      review_count: ratingStats ? ratingStats.count : 0,
      upcoming_open_slots: openSlotsByCenter.get(center.id) ?? 0,
    };
  });

  const q = filters.q?.trim().toLowerCase() ?? "";
  if (q) {
    enriched = enriched.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false),
    );
  }

  if (filters.city && filters.city.trim()) {
    const cityNorm = filters.city.trim().toLowerCase();
    enriched = enriched.filter((c) => c.city.toLowerCase() === cityNorm);
  }

  if (filters.care247) {
    enriched = enriched.filter((c) => c.is_24_7);
  }

  if (filters.ageGroup && isValidAgeGroup(filters.ageGroup)) {
    const [minM, maxM] = ageMonthsLookup[filters.ageGroup];
    enriched = enriched.filter((c) => c.min_age_months <= maxM && c.max_age_months >= minM);
  }

  if (typeof filters.maxPrice === "number" && filters.maxPrice > 0) {
    const maxCents = filters.maxPrice * 100;
    enriched = enriched.filter(
      (c) => c.min_price_cents !== null && c.min_price_cents <= maxCents,
    );
  }

  if (filters.availableOnly) {
    enriched = enriched.filter((c) => c.upcoming_open_slots > 0);
  }

  switch (filters.sort) {
    case "price_asc":
      enriched.sort(
        (a, b) =>
          (a.min_price_cents ?? Number.MAX_SAFE_INTEGER) -
          (b.min_price_cents ?? Number.MAX_SAFE_INTEGER),
      );
      break;
    case "price_desc":
      enriched.sort((a, b) => (b.min_price_cents ?? -1) - (a.min_price_cents ?? -1));
      break;
    case "rating_desc":
      enriched.sort(
        (a, b) =>
          (b.avg_rating ?? -1) - (a.avg_rating ?? -1) || b.review_count - a.review_count,
      );
      break;
    default:
      break;
  }

  if (filters.limit && filters.limit > 0) {
    enriched = enriched.slice(0, filters.limit);
  }

  return { data: { centers: enriched, cities }, error: null };
}

export async function getDaycareDetailData(
  centerId: string,
  parentId: string,
): Promise<QueryResult<DaycareDetailData | null>> {
  if (!isValidUuid(centerId)) {
    return { data: null, error: null };
  }

  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const { data: center, error: centerError } = await supabase
    .from("daycare_centers")
    .select(CENTER_SUMMARY_COLUMNS)
    .eq("id", centerId)
    .eq("is_published", true)
    .maybeSingle();

  if (centerError) {
    return {
      data: null,
      error: "Unable to load daycare center details right now. Please try again.",
    };
  }

  if (!center) {
    return { data: null, error: null };
  }

  const [plansRes, slotsRes, caregiversRes, reviewsRes, childrenRes, subsRes] =
    await Promise.all([
      supabase
        .from("pricing_plans")
        .select(
          "id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month, is_active",
        )
        .eq("center_id", centerId)
        .eq("is_active", true)
        .order("price_cents", { ascending: true }),
      supabase
        .from("availability_slots")
        .select(
          "id, center_id, slot_type, starts_at, ends_at, capacity, booked_count, is_active",
        )
        .eq("center_id", centerId)
        .eq("is_active", true)
        .gte("starts_at", nowIso)
        .order("starts_at", { ascending: true })
        .limit(120),
      supabase
        .from("caregivers")
        .select(
          "id, center_id, display_name, title, bio, years_experience, certifications, languages, is_background_checked, is_active, created_at, updated_at",
        )
        .eq("center_id", centerId)
        .eq("is_active", true)
        .order("years_experience", { ascending: false }),
      supabase
        .from("reviews")
        .select("id, booking_id, center_id, rating, comment, is_published, created_at, updated_at")
        .eq("center_id", centerId)
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("children")
        .select("id, parent_id, first_name, age_group, created_at, updated_at")
        .eq("parent_id", parentId)
        .order("created_at", { ascending: false }),
      supabase
        .from("subscriptions")
        .select(SUBSCRIPTION_SELECT)
        .eq("parent_id", parentId)
        .eq("center_id", centerId)
        .eq("status", "active")
        .gt("current_period_end", nowIso),
    ]);

  const reviews = (reviewsRes.data ?? []) as PublicReviewRecord[];
  const reviewCount = reviews.length;
  const avgRating =
    reviewCount > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount) * 10) / 10
      : null;

  return {
    data: {
      center: center as DaycareCenterSummary,
      pricingPlans: (plansRes.data ?? []) as PricingPlanRecord[],
      availabilitySlots: (slotsRes.data ?? []) as AvailabilitySlotRecord[],
      caregivers: (caregiversRes.data ?? []) as CaregiverRecord[],
      reviews,
      avgRating,
      reviewCount,
      children: (childrenRes.data ?? []) as ChildRecord[],
      activeSubscriptions: ((subsRes.data ?? []) as unknown as Record<string, unknown>[]).map(
        normalizeSubscriptionRow,
      ),
    },
    error: null,
  };
}

export interface CaregiverFilterParams {
  q?: string;
  city?: string;
  language?: string;
  backgroundCheckedOnly?: boolean;
  minExperience?: number | null;
}

export async function discoverCaregivers(
  filters: CaregiverFilterParams = {},
): Promise<QueryResult<{ caregivers: CaregiverCardModel[]; cities: string[]; languages: string[] }>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("caregivers")
    .select(
      `id, center_id, display_name, title, bio, years_experience, certifications, languages,
       is_background_checked, is_active, created_at, updated_at,
       center:daycare_centers(id, name, city, state, is_24_7)`,
    )
    .eq("is_active", true)
    .order("years_experience", { ascending: false })
    .limit(120);

  if (error) {
    return {
      data: { caregivers: [], cities: [], languages: [] },
      error: "Unable to load verified caregivers right now. Please try again.",
    };
  }

  // Only keep caregivers attached to publicly visible centers (enforced by RLS too).
  let list: CaregiverCardModel[] = ((data ?? []) as unknown as Record<string, unknown>[])
    .map((row) => ({
      ...(row as unknown as Omit<CaregiverCardModel, "center">),
      center: unwrapRelation(
        row.center as CaregiverCardModel["center"] | CaregiverCardModel["center"][],
      ),
    }))
    .filter((c) => c.center !== null);

  const cities = Array.from(
    new Set(list.map((c) => c.center?.city).filter((v): v is string => Boolean(v))),
  ).sort((a, b) => a.localeCompare(b));

  const languages = Array.from(new Set(list.flatMap((c) => c.languages ?? []))).sort((a, b) =>
    a.localeCompare(b),
  );

  const q = filters.q?.trim().toLowerCase() ?? "";
  if (q) {
    list = list.filter(
      (c) =>
        c.display_name.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        (c.bio?.toLowerCase().includes(q) ?? false) ||
        (c.center?.name.toLowerCase().includes(q) ?? false) ||
        c.certifications.some((cert) => cert.toLowerCase().includes(q)),
    );
  }

  if (filters.city && filters.city.trim()) {
    const cityNorm = filters.city.trim().toLowerCase();
    list = list.filter((c) => c.center?.city.toLowerCase() === cityNorm);
  }

  if (filters.language && filters.language.trim()) {
    const langNorm = filters.language.trim().toLowerCase();
    list = list.filter((c) => c.languages.some((l) => l.toLowerCase() === langNorm));
  }

  if (filters.backgroundCheckedOnly) {
    list = list.filter((c) => c.is_background_checked);
  }

  if (typeof filters.minExperience === "number" && filters.minExperience > 0) {
    list = list.filter((c) => c.years_experience >= filters.minExperience!);
  }

  return { data: { caregivers: list, cities, languages }, error: null };
}

export async function getCaregiverDetail(
  caregiverId: string,
): Promise<QueryResult<CaregiverDetailData | null>> {
  if (!isValidUuid(caregiverId)) {
    return { data: null, error: null };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("caregivers")
    .select(
      `id, center_id, display_name, title, bio, years_experience, certifications, languages,
       is_background_checked, is_active, created_at, updated_at,
       center:daycare_centers(id, name, city, state, is_24_7)`,
    )
    .eq("id", caregiverId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: "Unable to load caregiver details right now. Please try again.",
    };
  }

  if (!data) return { data: null, error: null };

  const row = data as unknown as Record<string, unknown>;
  const caregiver: CaregiverCardModel = {
    ...(row as unknown as Omit<CaregiverCardModel, "center">),
    center: unwrapRelation(
      row.center as CaregiverCardModel["center"] | CaregiverCardModel["center"][],
    ),
  };

  if (!caregiver.center) return { data: null, error: null };

  const { count } = await supabase
    .from("pricing_plans")
    .select("id", { count: "exact", head: true })
    .eq("center_id", caregiver.center.id)
    .eq("is_active", true);

  return {
    data: { caregiver, centerPlansCount: count ?? 0 },
    error: null,
  };
}

export async function getParentBookings(
  parentId: string,
): Promise<QueryResult<BookingListItem[]>> {
  const supabase = await createClient();
  const [bookingsRes, paymentMaps] = await Promise.all([
    supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("parent_id", parentId)
      .order("starts_at", { ascending: false })
      .limit(100),
    fetchParentLatestPaymentMaps(parentId),
  ]);

  if (bookingsRes.error) {
    return {
      data: [],
      error: "Unable to load your bookings right now. Please try again.",
    };
  }

  return {
    data: ((bookingsRes.data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
      const item = normalizeBookingRow(row);
      return {
        ...item,
        latest_payment: paymentMaps.byBookingId.get(item.id) ?? null,
      };
    }),
    error: null,
  };
}

export async function getParentBookingDetail(
  bookingId: string,
  parentId: string,
): Promise<QueryResult<{ booking: BookingListItem; existingReviewId: string | null } | null>> {
  if (!isValidUuid(bookingId)) {
    return { data: null, error: null };
  }

  const supabase = await createClient();
  const [bookingRes, reviewRes, paymentsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("id", bookingId)
      .eq("parent_id", parentId)
      .maybeSingle(),
    supabase
      .from("reviews")
      .select("id")
      .eq("booking_id", bookingId)
      .eq("parent_id", parentId)
      .maybeSingle(),
    supabase
      .from("payments")
      .select(
        "id, payment_status, payment_mode, transaction_reference, amount_cents, currency, paid_at, created_at",
      )
      .eq("booking_id", bookingId)
      .eq("user_id", parentId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (bookingRes.error) {
    return {
      data: null,
      error: "Unable to load this booking right now. Please try again.",
    };
  }

  if (!bookingRes.data) return { data: null, error: null };

  const paymentRows = (!paymentsRes.error && paymentsRes.data ? paymentsRes.data : []) as Array<{
    id: string;
    payment_status: DemoPaymentSummary["payment_status"];
    transaction_reference: string;
    amount_cents: number;
    currency: string;
    paid_at: string | null;
    created_at: string;
  }>;
  const preferredPayment =
    paymentRows.find((p) => p.payment_status === "successful") ?? paymentRows[0] ?? null;

  const booking = normalizeBookingRow(bookingRes.data as unknown as Record<string, unknown>);
  booking.latest_payment = preferredPayment
    ? {
        id: preferredPayment.id,
        payment_status: preferredPayment.payment_status,
        payment_mode: "demo",
        transaction_reference: preferredPayment.transaction_reference,
        amount_cents: preferredPayment.amount_cents,
        currency: preferredPayment.currency,
        paid_at: preferredPayment.paid_at,
        created_at: preferredPayment.created_at,
      }
    : null;

  return {
    data: {
      booking,
      existingReviewId: reviewRes.data?.id ?? null,
    },
    error: null,
  };
}

export async function getParentSubscriptionsPageData(
  parentId: string,
): Promise<
  QueryResult<{
    subscriptions: SubscriptionListItem[];
    children: ChildRecord[];
    monthlyPlans: Array<
      PricingPlanRecord & { center: { id: string; name: string; city: string; state: string } | null }
    >;
  }>
> {
  const supabase = await createClient();

  const [subsRes, childrenRes, plansRes, paymentMaps] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(SUBSCRIPTION_SELECT)
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("children")
      .select("id, parent_id, first_name, age_group, created_at, updated_at")
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false }),
    supabase
      .from("pricing_plans")
      .select(
        `id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month, is_active,
         center:daycare_centers(id, name, city, state)`,
      )
      .eq("billing_unit", "monthly")
      .eq("is_active", true)
      .order("price_cents", { ascending: true })
      .limit(100),
    fetchParentLatestPaymentMaps(parentId),
  ]);

  if (subsRes.error) {
    return {
      data: { subscriptions: [], children: [], monthlyPlans: [] },
      error: "Unable to load subscriptions right now. Please try again.",
    };
  }

  const monthlyPlans = ((plansRes.data ?? []) as unknown as Record<string, unknown>[])
    .map((row) => ({
      ...(row as unknown as PricingPlanRecord),
      center: unwrapRelation(
        row.center as
          | { id: string; name: string; city: string; state: string }
          | { id: string; name: string; city: string; state: string }[],
      ),
    }))
    .filter((p) => p.center !== null);

  return {
    data: {
      subscriptions: ((subsRes.data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
        const sub = normalizeSubscriptionRow(row);
        return {
          ...sub,
          latest_payment: paymentMaps.bySubscriptionId.get(sub.id) ?? null,
        };
      }),
      children: (childrenRes.data ?? []) as ChildRecord[],
      monthlyPlans,
    },
    error: null,
  };
}

export async function getParentSubscriptionDetail(
  subscriptionId: string,
  parentId: string,
): Promise<QueryResult<SubscriptionListItem | null>> {
  if (!isValidUuid(subscriptionId)) {
    return { data: null, error: null };
  }
  const supabase = await createClient();
  const [subRes, paymentsRes] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(SUBSCRIPTION_SELECT)
      .eq("id", subscriptionId)
      .eq("parent_id", parentId)
      .maybeSingle(),
    supabase
      .from("payments")
      .select(
        "id, payment_status, payment_mode, transaction_reference, amount_cents, currency, paid_at, created_at",
      )
      .eq("subscription_id", subscriptionId)
      .eq("user_id", parentId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (subRes.error) {
    return {
      data: null,
      error: "Unable to load this subscription right now. Please try again.",
    };
  }
  if (!subRes.data) return { data: null, error: null };

  const sub = normalizeSubscriptionRow(subRes.data as unknown as Record<string, unknown>);
  const paymentRows = (!paymentsRes.error && paymentsRes.data ? paymentsRes.data : []) as Array<{
    id: string;
    payment_status: DemoPaymentSummary["payment_status"];
    transaction_reference: string;
    amount_cents: number;
    currency: string;
    paid_at: string | null;
    created_at: string;
  }>;
  const preferredPayment =
    paymentRows.find((p) => p.payment_status === "successful") ?? paymentRows[0] ?? null;

  sub.latest_payment = preferredPayment
    ? {
        id: preferredPayment.id,
        payment_status: preferredPayment.payment_status,
        payment_mode: "demo",
        transaction_reference: preferredPayment.transaction_reference,
        amount_cents: preferredPayment.amount_cents,
        currency: preferredPayment.currency,
        paid_at: preferredPayment.paid_at,
        created_at: preferredPayment.created_at,
      }
    : null;

  return { data: sub, error: null };
}

export async function getParentNotifications(
  parentId: string,
): Promise<QueryResult<NotificationRecord[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id, user_id, type, title, body, related_booking_id, related_center_id, is_read, read_at, created_at, updated_at",
    )
    .eq("user_id", parentId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return {
      data: [],
      error: "Unable to load notifications right now. Please try again.",
    };
  }

  return { data: (data ?? []) as NotificationRecord[], error: null };
}

export async function getParentReviewsPageData(
  parentId: string,
): Promise<
  QueryResult<{
    reviews: ParentReviewRecord[];
    eligibleBookings: EligibleReviewBooking[];
  }>
> {
  const supabase = await createClient();

  const [reviewsRes, completedRes] = await Promise.all([
    supabase
      .from("reviews")
      .select(
        `id, booking_id, parent_id, center_id, rating, comment, is_published, created_at, updated_at,
         center:daycare_centers(id, name, city, state)`,
      )
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("bookings")
      .select(
        `id, center_id, starts_at, ends_at,
         child:children(first_name),
         center:daycare_centers(id, name, city, state)`,
      )
      .eq("parent_id", parentId)
      .eq("status", "completed")
      .order("ends_at", { ascending: false })
      .limit(100),
  ]);

  if (reviewsRes.error || completedRes.error) {
    return {
      data: { reviews: [], eligibleBookings: [] },
      error: "Unable to load reviews right now. Please try again.",
    };
  }

  const reviews: ParentReviewRecord[] = (
    (reviewsRes.data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as Omit<ParentReviewRecord, "center">),
    center: unwrapRelation(
      row.center as ParentReviewRecord["center"] | ParentReviewRecord["center"][],
    ),
  }));

  const reviewedBookingIds = new Set(reviews.map((r) => r.booking_id));
  const eligibleBookings: EligibleReviewBooking[] = (
    (completedRes.data ?? []) as unknown as Record<string, unknown>[]
  )
    .filter((b) => !reviewedBookingIds.has(String(b.id)))
    .map((b) => ({
      id: String(b.id),
      center_id: String(b.center_id),
      starts_at: String(b.starts_at),
      ends_at: String(b.ends_at),
      child: unwrapRelation(
        b.child as EligibleReviewBooking["child"] | EligibleReviewBooking["child"][],
      ),
      center: unwrapRelation(
        b.center as EligibleReviewBooking["center"] | EligibleReviewBooking["center"][],
      ),
    }));

  return { data: { reviews, eligibleBookings }, error: null };
}

export async function getParentPayments(
  parentId: string,
): Promise<QueryResult<{ payments: ParentPaymentListItem[]; schemaPending: boolean }>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(PAYMENT_SELECT)
    .eq("user_id", parentId)
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    const msg = error.message.toLowerCase();
    const missingTable =
      msg.includes("does not exist") ||
      msg.includes("schema cache") ||
      msg.includes("could not find the table");
    if (missingTable) {
      return {
        data: { payments: [], schemaPending: true },
        error: null,
      };
    }
    return {
      data: { payments: [], schemaPending: false },
      error: "Unable to load demo payment history right now.",
    };
  }

  return {
    data: {
      payments: ((data ?? []) as unknown as Record<string, unknown>[]).map(
        normalizeParentPaymentRow,
      ),
      schemaPending: false,
    },
    error: null,
  };
}

export async function getParentPaymentDetail(
  paymentId: string,
  parentId: string,
): Promise<QueryResult<ParentPaymentListItem | null>> {
  if (!isValidUuid(paymentId)) {
    return { data: null, error: null };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(PAYMENT_SELECT)
    .eq("id", paymentId)
    .eq("user_id", parentId)
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: "Unable to load this demo payment receipt right now.",
    };
  }
  if (!data) return { data: null, error: null };

  return {
    data: normalizeParentPaymentRow(data as unknown as Record<string, unknown>),
    error: null,
  };
}
