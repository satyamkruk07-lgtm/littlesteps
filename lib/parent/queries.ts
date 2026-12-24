import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type {
  AvailabilitySlotRecord,
  BookingListItem,
  CaregiverCardModel,
  CaregiverRecord,
  ChildRecord,
  DaycareCardModel,
  DaycareDetailData,
  DemoPaymentSummary,
  EligibleReviewBooking,
  NotificationRecord,
  ParentOverviewData,
  ParentPaymentListItem,
  ParentReviewRecord,
  PricingPlanRecord,
  PublicCenterLocationMatch,
  PublicDaycareCenterSummary,
  PublicReviewRecord,
  QueryResult,
  SubscriptionListItem,
  CaregiverDetailData,
} from "@/types/parent";
import {
  calculateHaversineKm,
  maskNeighborhoodCoordinate,
  resolveLocationQuery,
} from "@/lib/location/geo";
import {
  filterAndSortDiscoveryCenters,
  type SlotTimingWindow,
  type TimeWindowFilter,
} from "@/lib/parent/discovery-filter-core";
import { isValidUuid } from "@/lib/parent/validation";

interface CenterRefRow {
  id: string;
  name: string;
  city: string;
  state: string;
  address_line1: string | null;
  is_24_7: boolean;
}

function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function isMissingRelationOrRpcError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "42883" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the") ||
    msg.includes("schema cache")
  );
}

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

const PUBLIC_CENTER_VIEW_COLUMNS =
  "id, name, slug, description, city, state, country, is_24_7, min_age_months, max_age_months";

const LEGACY_CENTER_SUMMARY_COLUMNS =
  "id, name, slug, description, city, state, country, is_24_7, min_age_months, max_age_months";

const BOOKING_SELECT_NO_CENTER = `
  id, parent_id, child_id, center_id, slot_id, pricing_plan_id, subscription_id,
  booking_type, status, payment_status, post_completion_contact_authorized,
  starts_at, ends_at, total_price_cents, currency, parent_notes, provider_notes,
  status_changed_at, created_at, updated_at,
  child:children(id, first_name, age_group),
  pricing_plan:pricing_plans(id, name, billing_unit)
`;

const SUBSCRIPTION_SELECT_NO_CENTER = `
  id, parent_id, child_id, center_id, pricing_plan_id, status, payment_status,
  monthly_price_cents, currency, current_period_start, current_period_end,
  approved_at, approval_notes, cancelled_at, cancellation_reason, created_at, updated_at,
  child:children(id, first_name, age_group),
  pricing_plan:pricing_plans(id, name, included_hours_per_month)
`;

const PAYMENT_SELECT_NO_CENTER = `
  id, user_id, center_id, booking_id, subscription_id, amount_cents, currency,
  payment_provider, payment_mode, payment_method, payment_status,
  transaction_reference, failure_reason, paid_at, created_at, updated_at,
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

/**
 * Resolves safe center summary metadata for Parent's OWN bookings,
 * subscriptions, payments, and reviews without exposing base-table draft fields.
 * Uses `get_parent_booking_centers` RPC post-migration; gracefully falls back to
 * minimal base columns ONLY before 20261224020000 is applied.
 */
async function fetchParentCenterMap(
  supabase: SupabaseClient,
  centerIds: string[],
): Promise<Map<string, CenterRefRow>> {
  const map = new Map<string, CenterRefRow>();
  const uniqueIds = Array.from(new Set(centerIds.filter((id) => isValidUuid(id))));
  if (uniqueIds.length === 0) return map;

  const { data, error } = await supabase.rpc("get_parent_booking_centers", {
    p_center_ids: uniqueIds,
  });

  if (!error && Array.isArray(data)) {
    for (const row of data as Array<Record<string, unknown>>) {
      map.set(String(row.id), {
        id: String(row.id),
        name: String(row.name),
        city: String(row.city),
        state: String(row.state),
        address_line1:
          typeof row.address_line1 === "string" ? row.address_line1 : null,
        is_24_7: Boolean(row.is_24_7),
      });
    }
    return map;
  }

  if (isMissingRelationOrRpcError(error)) {
    const { data: legacyData } = await supabase
      .from("daycare_centers")
      .select("id, name, city, state, address_line1, is_24_7")
      .in("id", uniqueIds);

    for (const row of legacyData ?? []) {
      map.set(String(row.id), {
        id: String(row.id),
        name: String(row.name),
        city: String(row.city),
        state: String(row.state),
        address_line1:
          typeof row.address_line1 === "string" ? row.address_line1 : null,
        is_24_7: Boolean(row.is_24_7),
      });
    }
  }

  return map;
}

function normalizeBookingRow(
  row: Record<string, unknown>,
  centerMap: Map<string, CenterRefRow>,
): BookingListItem {
  const cid = String(row.center_id);
  const centerRef = centerMap.get(cid) ?? null;
  return {
    ...(row as unknown as Omit<BookingListItem, "child" | "center" | "pricing_plan">),
    child: unwrapRelation(row.child as BookingListItem["child"] | BookingListItem["child"][]),
    center: centerRef
      ? {
          id: centerRef.id,
          name: centerRef.name,
          city: centerRef.city,
          state: centerRef.state,
          address_line1: centerRef.address_line1,
          is_24_7: centerRef.is_24_7,
        }
      : null,
    pricing_plan: unwrapRelation(
      row.pricing_plan as BookingListItem["pricing_plan"] | BookingListItem["pricing_plan"][],
    ),
  };
}

function normalizeSubscriptionRow(
  row: Record<string, unknown>,
  centerMap: Map<string, CenterRefRow>,
): SubscriptionListItem {
  const cid = String(row.center_id);
  const centerRef = centerMap.get(cid) ?? null;
  return {
    ...(row as unknown as Omit<
      SubscriptionListItem,
      "child" | "center" | "pricing_plan"
    >),
    child: unwrapRelation(
      row.child as SubscriptionListItem["child"] | SubscriptionListItem["child"][],
    ),
    center: centerRef
      ? {
          id: centerRef.id,
          name: centerRef.name,
          city: centerRef.city,
          state: centerRef.state,
        }
      : null,
    pricing_plan: unwrapRelation(
      row.pricing_plan as
        | SubscriptionListItem["pricing_plan"]
        | SubscriptionListItem["pricing_plan"][],
    ),
  };
}

function normalizeParentPaymentRow(
  row: Record<string, unknown>,
  centerMap: Map<string, CenterRefRow>,
): ParentPaymentListItem {
  const rawBooking = unwrapRelation(
    row.booking as Record<string, unknown> | Record<string, unknown>[] | null,
  );
  const rawSub = unwrapRelation(
    row.subscription as Record<string, unknown> | Record<string, unknown>[] | null,
  );
  const centerRef = centerMap.get(String(row.center_id)) ?? null;

  return {
    ...(row as unknown as Omit<
      ParentPaymentListItem,
      "center" | "booking" | "subscription"
    >),
    center: centerRef
      ? {
          id: centerRef.id,
          name: centerRef.name,
          city: centerRef.city,
          state: centerRef.state,
        }
      : null,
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
      if (
        !existing ||
        (existing.payment_status !== "successful" &&
          summary.payment_status === "successful")
      ) {
        byBookingId.set(row.booking_id, summary);
      }
    }
    if (row.subscription_id) {
      const existing = bySubscriptionId.get(row.subscription_id);
      if (
        !existing ||
        (existing.payment_status !== "successful" &&
          summary.payment_status === "successful")
      ) {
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
      .select(BOOKING_SELECT_NO_CENTER)
      .eq("parent_id", parentId)
      .in("status", ["requested", "accepted"])
      .gte("ends_at", nowIso)
      .order("starts_at", { ascending: true })
      .limit(4),
    discoverDaycareCenters({ limit: 3, sort: "newest" }),
  ]);

  const bookingRows = (upcomingBookingsRes.data ?? []) as unknown as Record<
    string,
    unknown
  >[];
  const centerMap = await fetchParentCenterMap(
    supabase,
    bookingRows.map((b) => String(b.center_id)),
  );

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
      upcomingBookings: bookingRows.map((row) =>
        normalizeBookingRow(row, centerMap),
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
  let { data, error } = await supabase
    .from("children")
    .select("id, parent_id, first_name, age_group, created_at, updated_at")
    .eq("parent_id", parentId)
    .eq("is_anonymized", false)
    .order("created_at", { ascending: false });

  if (isMissingColumnError(error)) {
    const fallback = await supabase
      .from("children")
      .select("id, parent_id, first_name, age_group, created_at, updated_at")
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false });
    data = fallback.data;
    error = fallback.error;
  }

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
  locality?: string;
  postalCode?: string;
  searchLat?: number | null;
  searchLng?: number | null;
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

export interface DaycareDiscoveryResult {
  centers: DaycareCardModel[];
  cities: string[];
  originLabel?: string | null;
  originLat?: number | null;
  originLng?: number | null;
  locationInvalid?: boolean;
}

function filterAndSortCenters(
  enriched: Array<DaycareCardModel & { open_slot_windows?: SlotTimingWindow[] }>,
  filters: DaycareFilterParams,
): DaycareCardModel[] {
  return filterAndSortDiscoveryCenters(enriched, filters);
}

async function discoverDaycareCentersLegacy(
  supabase: SupabaseClient,
  filters: DaycareFilterParams,
): Promise<QueryResult<DaycareDiscoveryResult>> {
  const nowIso = new Date().toISOString();
  const { data: rawCenters, error: centersError } = await supabase
    .from("daycare_centers")
    .select(LEGACY_CENTER_SUMMARY_COLUMNS)
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .limit(100);

  if (centersError) {
    return {
      data: { centers: [], cities: [] },
      error: "Unable to load verified daycare centers right now. Please try again.",
    };
  }

  const baseCenters = (rawCenters ?? []) as PublicDaycareCenterSummary[];
  const cities = Array.from(new Set(baseCenters.map((c) => c.city))).sort((a, b) =>
    a.localeCompare(b),
  );
  if (baseCenters.length === 0) return { data: { centers: [], cities }, error: null };

  const centerIds = baseCenters.map((c) => c.id);
  const [plansRes, reviewsRes, slotsRes, descModRes] = await Promise.all([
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
    supabase
      .from("daycare_centers")
      .select("id, approved_description")
      .in("id", centerIds),
  ]);

  const approvedDescMap = new Map<string, string | null>();
  const canUsePreMigrationFallback = isMissingColumnError(descModRes.error);
  if (!descModRes.error && Array.isArray(descModRes.data)) {
    for (const row of descModRes.data) {
      approvedDescMap.set(
        String(row.id),
        typeof row.approved_description === "string"
          ? row.approved_description
          : null,
      );
    }
  }

  const plansByCenter = new Map<
    string,
    Array<{ price_cents: number; currency: string; billing_unit: PricingPlanRecord["billing_unit"] }>
  >();
  for (const plan of plansRes.data ?? []) {
    const list = plansByCenter.get(plan.center_id) ?? [];
    list.push({
      price_cents: plan.price_cents,
      currency: plan.currency,
      billing_unit: plan.billing_unit,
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

  const enriched: DaycareCardModel[] = baseCenters.map((center) => {
    const centerPlans = plansByCenter.get(center.id) ?? [];
    const lowest = [...centerPlans].sort((a, b) => a.price_cents - b.price_cents)[0] ?? null;
    const ratingStats = ratingsByCenter.get(center.id);

    return {
      ...center,
      description: !descModRes.error
        ? (approvedDescMap.get(center.id) ?? null)
        : canUsePreMigrationFallback
          ? center.description
          : null,
      min_price_cents: lowest ? lowest.price_cents : null,
      min_price_currency: lowest ? lowest.currency : "USD",
      min_price_unit: lowest ? lowest.billing_unit : null,
      avg_rating: ratingStats
        ? Math.round((ratingStats.sum / ratingStats.count) * 10) / 10
        : null,
      review_count: ratingStats ? ratingStats.count : 0,
      upcoming_open_slots: openSlotsByCenter.get(center.id) ?? 0,
    };
  });

  return { data: { centers: filterAndSortCenters(enriched, filters), cities }, error: null };
}

export async function discoverDaycareCenters(
  filters: DaycareFilterParams = {},
): Promise<QueryResult<DaycareDiscoveryResult>> {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  // Primary path: read strictly from safe public view (zero base-table draft access).
  const { data: viewCenters, error: viewError } = await supabase
    .from("public_daycare_centers")
    .select(PUBLIC_CENTER_VIEW_COLUMNS)
    .order("name", { ascending: true })
    .limit(100);

  if (isMissingRelationOrRpcError(viewError)) {
    return await discoverDaycareCentersLegacy(supabase, filters);
  }

  if (viewError) {
    return {
      data: { centers: [], cities: [] },
      error: "Unable to load verified daycare centers right now. Please try again.",
    };
  }

  const baseCenters = (viewCenters ?? []) as PublicDaycareCenterSummary[];
  const cities = Array.from(new Set(baseCenters.map((c) => c.city))).sort((a, b) =>
    a.localeCompare(b),
  );

  if (baseCenters.length === 0) {
    return { data: { centers: [], cities }, error: null };
  }

  const centerIds = baseCenters.map((c) => c.id);

  const [plansRes, reviewsRes, slotsRes, servicesRes, catRes, ageRes, certRes] = await Promise.all([
    supabase
      .from("public_pricing_plans")
      .select("id, center_id, billing_unit, price_cents, currency, age_group")
      .in("center_id", centerIds),
    supabase
      .from("public_reviews")
      .select("center_id, rating")
      .in("center_id", centerIds),
    supabase
      .from("public_availability_slots")
      .select("center_id, starts_at, ends_at, has_availability")
      .in("center_id", centerIds)
      .gte("starts_at", nowIso),
    supabase
      .from("public_daycare_services")
      .select(
        "center_id, offers_day_care, offers_night_care, offers_emergency_care, day_start_time, day_end_time, night_start_time, night_end_time",
      )
      .in("center_id", centerIds),
    supabase
      .from("public_center_categories")
      .select("center_id, slug, name")
      .in("center_id", centerIds),
    supabase
      .from("public_center_age_groups")
      .select("center_id, slug")
      .in("center_id", centerIds),
    supabase
      .from("public_center_certifications")
      .select("center_id, certification_category")
      .in("center_id", centerIds),
  ]);

  const plansByCenter = new Map<
    string,
    Array<{ price_cents: number; currency: string; billing_unit: PricingPlanRecord["billing_unit"] }>
  >();
  for (const plan of plansRes.data ?? []) {
    const list = plansByCenter.get(plan.center_id) ?? [];
    list.push({
      price_cents: plan.price_cents,
      currency: plan.currency,
      billing_unit: plan.billing_unit,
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
  const slotWindowsByCenter = new Map<string, SlotTimingWindow[]>();
  for (const slot of slotsRes.data ?? []) {
    if (slot.has_availability === true) {
      openSlotsByCenter.set(
        slot.center_id,
        (openSlotsByCenter.get(slot.center_id) ?? 0) + 1,
      );
      const winList = slotWindowsByCenter.get(slot.center_id) ?? [];
      winList.push({ starts_at: slot.starts_at, ends_at: slot.ends_at });
      slotWindowsByCenter.set(slot.center_id, winList);
    }
  }

  const servicesByCenter = new Map<
    string,
    {
      offers_day_care: boolean;
      offers_night_care: boolean;
      offers_emergency_care: boolean;
      day_start_time: string | null;
      day_end_time: string | null;
      night_start_time: string | null;
      night_end_time: string | null;
    }
  >();
  if (!servicesRes.error && Array.isArray(servicesRes.data)) {
    for (const svc of servicesRes.data) {
      servicesByCenter.set(String(svc.center_id), {
        offers_day_care: Boolean(svc.offers_day_care),
        offers_night_care: Boolean(svc.offers_night_care),
        offers_emergency_care: Boolean(svc.offers_emergency_care),
        day_start_time: svc.day_start_time ? String(svc.day_start_time) : null,
        day_end_time: svc.day_end_time ? String(svc.day_end_time) : null,
        night_start_time: svc.night_start_time ? String(svc.night_start_time) : null,
        night_end_time: svc.night_end_time ? String(svc.night_end_time) : null,
      });
    }
  }

  const categoriesByCenter = new Map<string, Array<{ slug: string; name: string }>>();
  if (!catRes.error && Array.isArray(catRes.data)) {
    for (const row of catRes.data) {
      const list = categoriesByCenter.get(String(row.center_id)) ?? [];
      list.push({ slug: String(row.slug), name: String(row.name) });
      categoriesByCenter.set(String(row.center_id), list);
    }
  }

  const ageSlugsByCenter = new Map<string, string[]>();
  if (!ageRes.error && Array.isArray(ageRes.data)) {
    for (const row of ageRes.data) {
      const list = ageSlugsByCenter.get(String(row.center_id)) ?? [];
      list.push(String(row.slug));
      ageSlugsByCenter.set(String(row.center_id), list);
    }
  }

  const certsByCenter = new Map<string, string[]>();
  if (!certRes.error && Array.isArray(certRes.data)) {
    for (const row of certRes.data) {
      const list = certsByCenter.get(String(row.center_id)) ?? [];
      list.push(String(row.certification_category));
      certsByCenter.set(String(row.center_id), list);
    }
  }

  const enriched: Array<DaycareCardModel & { open_slot_windows?: SlotTimingWindow[] }> =
    baseCenters.map((center) => {
      const centerPlans = plansByCenter.get(center.id) ?? [];
      const lowest =
        [...centerPlans].sort((a, b) => a.price_cents - b.price_cents)[0] ?? null;
      const ratingStats = ratingsByCenter.get(center.id);
      const svc = servicesByCenter.get(center.id);
      const certCats = certsByCenter.get(center.id) ?? [];

      return {
        ...center,
        offers_day_care: svc ? svc.offers_day_care : true,
        offers_night_care: svc ? svc.offers_night_care : center.is_24_7,
        offers_emergency_care: svc ? svc.offers_emergency_care : false,
        day_start_time: svc?.day_start_time ?? "07:00",
        day_end_time: svc?.day_end_time ?? "19:00",
        night_start_time: svc?.night_start_time ?? "19:00",
        night_end_time: svc?.night_end_time ?? "07:00",
        min_price_cents: lowest ? lowest.price_cents : null,
        min_price_currency: lowest ? lowest.currency : "USD",
        min_price_unit: lowest ? lowest.billing_unit : null,
        avg_rating: ratingStats
          ? Math.round((ratingStats.sum / ratingStats.count) * 10) / 10
          : null,
        review_count: ratingStats ? ratingStats.count : 0,
        upcoming_open_slots: openSlotsByCenter.get(center.id) ?? 0,
        categories: categoriesByCenter.get(center.id) ?? [],
        age_group_slugs: ageSlugsByCenter.get(center.id) ?? [],
        verified_certifications_count: certCats.length,
        verified_certification_categories: Array.from(new Set(certCats)),
        open_slot_windows: slotWindowsByCenter.get(center.id) ?? [],
      };
    });

  // Location & Radius enrichment (authoritative DB RPC when applied, with city-centroid fallback)
  let locationInvalid = false;
  const hasExplicitLatLng =
    filters.searchLat !== null &&
    filters.searchLat !== undefined &&
    filters.searchLng !== null &&
    filters.searchLng !== undefined;

  if (
    hasExplicitLatLng &&
    (!Number.isFinite(filters.searchLat) ||
      !Number.isFinite(filters.searchLng) ||
      (filters.searchLat as number) < -90 ||
      (filters.searchLat as number) > 90 ||
      (filters.searchLng as number) < -180 ||
      (filters.searchLng as number) > 180)
  ) {
    locationInvalid = true;
  }

  const manualGeoOrigin = !hasExplicitLatLng
    ? resolveLocationQuery(filters.locality || filters.postalCode || filters.city)
    : null;
  const effectiveLat = !locationInvalid
    ? hasExplicitLatLng
      ? (filters.searchLat as number)
      : (manualGeoOrigin?.lat ?? null)
    : null;
  const effectiveLng = !locationInvalid
    ? hasExplicitLatLng
      ? (filters.searchLng as number)
      : (manualGeoOrigin?.lng ?? null)
    : null;
  const originLabel = hasExplicitLatLng
    ? "Current Location"
    : manualGeoOrigin?.label ?? (filters.city?.trim() || null);

  if (locationInvalid) {
    return {
      data: {
        centers: [],
        cities,
        originLabel: null,
        originLat: null,
        originLng: null,
        locationInvalid: true,
      },
      error: "The supplied location coordinates are invalid. Search manually by city or postal prefix instead.",
    };
  }

  const { data: locRows, error: locError } = await supabase.rpc(
    "search_public_daycare_locations",
    {
      p_search_lat: effectiveLat,
      p_search_lng: effectiveLng,
      p_radius_km:
        typeof filters.radiusKm === "number" && filters.radiusKm > 0
          ? filters.radiusKm
          : null,
      p_city: filters.city?.trim() || null,
      p_locality: filters.locality?.trim() || null,
      p_postal_prefix: filters.postalCode?.trim() || null,
    },
  );

  let locatedEnriched = enriched;
  if (!locError && Array.isArray(locRows)) {
    const locMap = new Map<string, PublicCenterLocationMatch>();
    for (const row of locRows as PublicCenterLocationMatch[]) {
      locMap.set(row.center_id, row);
    }
    locatedEnriched = enriched
      .filter((c) => locMap.has(c.id))
      .map((c) => {
        const match = locMap.get(c.id)!;
        return {
          ...c,
          postal_prefix: match.postal_prefix,
          approx_lat:
            typeof match.approx_lat === "number" ? Number(match.approx_lat) : null,
          approx_lng:
            typeof match.approx_lng === "number" ? Number(match.approx_lng) : null,
          approximate_km:
            typeof match.approximate_km === "number"
              ? Number(match.approximate_km)
              : null,
        };
      });
  } else {
    // Pre-migration location fallback: estimate using city centroid + neighborhood mask
    locatedEnriched = enriched
      .map((c) => {
        const cCoord = resolveLocationQuery(c.city);
        const km =
          effectiveLat !== null && effectiveLng !== null && cCoord
            ? calculateHaversineKm(effectiveLat, effectiveLng, cCoord.lat, cCoord.lng)
            : null;
        return {
          ...c,
          approx_lat: cCoord ? maskNeighborhoodCoordinate(cCoord.lat) : null,
          approx_lng: cCoord ? maskNeighborhoodCoordinate(cCoord.lng) : null,
          approximate_km: km,
        };
      })
      .filter((c) => {
        if (filters.locality?.trim()) {
          const loc = filters.locality.trim().toLowerCase();
          if (
            !c.city.toLowerCase().includes(loc) &&
            !c.state.toLowerCase().includes(loc) &&
            !c.name.toLowerCase().includes(loc)
          ) {
            return false;
          }
        }
        if (
          typeof filters.radiusKm === "number" &&
          filters.radiusKm > 0 &&
          effectiveLat !== null &&
          effectiveLng !== null
        ) {
          return typeof c.approximate_km === "number" && c.approximate_km <= filters.radiusKm;
        }
        return true;
      });
  }

  return {
    data: {
      centers: filterAndSortCenters(locatedEnriched, filters),
      cities,
      originLabel,
      originLat: effectiveLat,
      originLng: effectiveLng,
      locationInvalid: false,
    },
    error: null,
  };
}

async function getDaycareDetailDataLegacy(
  supabase: SupabaseClient,
  centerId: string,
  parentId: string,
): Promise<QueryResult<DaycareDetailData | null>> {
  const nowIso = new Date().toISOString();
  const { data: center, error: centerError } = await supabase
    .from("daycare_centers")
    .select(LEGACY_CENTER_SUMMARY_COLUMNS)
    .eq("id", centerId)
    .eq("is_published", true)
    .maybeSingle();

  if (centerError) {
    return {
      data: null,
      error: "Unable to load daycare center details right now. Please try again.",
    };
  }
  if (!center) return { data: null, error: null };

  const [
    plansRes,
    slotsRes,
    caregiversRes,
    reviewsRes,
    childrenRes,
    subsRes,
    descModRes,
    cgModRes,
  ] = await Promise.all([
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
      .select("id, center_id, slot_type, starts_at, ends_at, capacity, booked_count, is_active")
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
      .eq("is_background_checked", true)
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
      .select(SUBSCRIPTION_SELECT_NO_CENTER)
      .eq("parent_id", parentId)
      .eq("center_id", centerId)
      .eq("status", "active")
      .gt("current_period_end", nowIso),
    supabase
      .from("daycare_centers")
      .select("approved_description")
      .eq("id", centerId)
      .maybeSingle(),
    supabase
      .from("caregivers")
      .select("id, approved_bio")
      .eq("center_id", centerId)
      .eq("is_active", true)
      .eq("is_background_checked", true),
  ]);

  const safeCenter: PublicDaycareCenterSummary = {
    ...(center as PublicDaycareCenterSummary),
    description: !descModRes.error
      ? typeof descModRes.data?.approved_description === "string"
        ? descModRes.data.approved_description
        : null
      : isMissingColumnError(descModRes.error)
        ? (center as PublicDaycareCenterSummary).description
        : null,
  };

  const approvedBioMap = new Map<string, string | null>();
  const canUsePreMigrationBioFallback = isMissingColumnError(cgModRes.error);
  if (!cgModRes.error && Array.isArray(cgModRes.data)) {
    for (const row of cgModRes.data) {
      approvedBioMap.set(
        String(row.id),
        typeof row.approved_bio === "string" ? row.approved_bio : null,
      );
    }
  }

  const safeCaregivers = ((caregiversRes.data ?? []) as CaregiverRecord[]).map((cg) => ({
    ...cg,
    bio: !cgModRes.error
      ? (approvedBioMap.get(cg.id) ?? null)
      : canUsePreMigrationBioFallback
        ? cg.bio
        : null,
  }));

  const reviews = (reviewsRes.data ?? []) as PublicReviewRecord[];
  const reviewCount = reviews.length;
  const avgRating =
    reviewCount > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount) * 10) / 10
      : null;

  const centerMap = new Map<string, CenterRefRow>([
    [
      safeCenter.id,
      {
        id: safeCenter.id,
        name: safeCenter.name,
        city: safeCenter.city,
        state: safeCenter.state,
        address_line1: null,
        is_24_7: safeCenter.is_24_7,
      },
    ],
  ]);

  return {
    data: {
      center: safeCenter,
      pricingPlans: (plansRes.data ?? []) as PricingPlanRecord[],
      availabilitySlots: (slotsRes.data ?? []) as AvailabilitySlotRecord[],
      caregivers: safeCaregivers,
      reviews,
      avgRating,
      reviewCount,
      children: (childrenRes.data ?? []) as ChildRecord[],
      activeSubscriptions: (
        (subsRes.data ?? []) as unknown as Record<string, unknown>[]
      ).map((r) => normalizeSubscriptionRow(r, centerMap)),
      verifiedCertifications: [],
    },
    error: null,
  };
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

  const { data: viewCenter, error: viewError } = await supabase
    .from("public_daycare_centers")
    .select(PUBLIC_CENTER_VIEW_COLUMNS)
    .eq("id", centerId)
    .maybeSingle();

  if (isMissingRelationOrRpcError(viewError)) {
    return await getDaycareDetailDataLegacy(supabase, centerId, parentId);
  }

  if (viewError) {
    return {
      data: null,
      error: "Unable to load daycare center details right now. Please try again.",
    };
  }

  if (!viewCenter) {
    return { data: null, error: null };
  }

  const safeCenter = viewCenter as PublicDaycareCenterSummary;

  const [plansRes, slotsRes, caregiversRes, reviewsRes, childrenRes, subsRes, certsRes] =
    await Promise.all([
      supabase
        .from("public_pricing_plans")
        .select(
          "id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month",
        )
        .eq("center_id", centerId)
        .order("price_cents", { ascending: true }),
      supabase
        .from("public_availability_slots")
        .select("id, center_id, slot_type, starts_at, ends_at, has_availability")
        .eq("center_id", centerId)
        .gte("starts_at", nowIso)
        .order("starts_at", { ascending: true })
        .limit(120),
      supabase
        .from("public_caregivers")
        .select(
          "id, center_id, display_name, title, bio, years_experience, certifications, languages",
        )
        .eq("center_id", centerId)
        .order("years_experience", { ascending: false }),
      supabase
        .from("public_reviews")
        .select("id, center_id, rating, comment, created_at")
        .eq("center_id", centerId)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("children")
        .select("id, parent_id, first_name, age_group, created_at, updated_at")
        .eq("parent_id", parentId)
        .order("created_at", { ascending: false }),
      supabase
        .from("subscriptions")
        .select(SUBSCRIPTION_SELECT_NO_CENTER)
        .eq("parent_id", parentId)
        .eq("center_id", centerId)
        .eq("status", "active")
        .gt("current_period_end", nowIso),
      supabase
        .from("public_center_certifications")
        .select(
          "id, center_id, certification_category, issuing_authority, verified_at, expires_at",
        )
        .eq("center_id", centerId)
        .order("verified_at", { ascending: false }),
    ]);

  const safeCaregivers: CaregiverRecord[] = (
    (caregiversRes.data ?? []) as Array<Record<string, unknown>>
  ).map((row) => ({
    id: String(row.id),
    center_id: String(row.center_id),
    display_name: String(row.display_name),
    title: String(row.title),
    bio: typeof row.bio === "string" ? row.bio : null,
    years_experience: Number(row.years_experience ?? 0),
    certifications: Array.isArray(row.certifications)
      ? (row.certifications as string[])
      : [],
    languages: Array.isArray(row.languages) ? (row.languages as string[]) : [],
    is_background_checked: true,
    is_active: true,
  }));

  const reviews = (reviewsRes.data ?? []) as PublicReviewRecord[];
  const reviewCount = reviews.length;
  const avgRating =
    reviewCount > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount) * 10) / 10
      : null;

  const centerMap = new Map<string, CenterRefRow>([
    [
      safeCenter.id,
      {
        id: safeCenter.id,
        name: safeCenter.name,
        city: safeCenter.city,
        state: safeCenter.state,
        address_line1: null,
        is_24_7: safeCenter.is_24_7,
      },
    ],
  ]);

  return {
    data: {
      center: safeCenter,
      pricingPlans: (plansRes.data ?? []) as PricingPlanRecord[],
      availabilitySlots: (slotsRes.data ?? []) as AvailabilitySlotRecord[],
      caregivers: safeCaregivers,
      reviews,
      avgRating,
      reviewCount,
      children: (childrenRes.data ?? []) as ChildRecord[],
      activeSubscriptions: (
        (subsRes.data ?? []) as unknown as Record<string, unknown>[]
      ).map((r) => normalizeSubscriptionRow(r, centerMap)),
      verifiedCertifications:
        !certsRes.error && Array.isArray(certsRes.data)
          ? (certsRes.data as DaycareDetailData["verifiedCertifications"])
          : [],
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

function applyCaregiverFilters(
  list: CaregiverCardModel[],
  filters: CaregiverFilterParams,
): { caregivers: CaregiverCardModel[]; cities: string[]; languages: string[] } {
  const cities = Array.from(
    new Set(list.map((c) => c.center?.city).filter((v): v is string => Boolean(v))),
  ).sort((a, b) => a.localeCompare(b));

  const languages = Array.from(new Set(list.flatMap((c) => c.languages ?? []))).sort(
    (a, b) => a.localeCompare(b),
  );

  let filtered = list;
  const q = filters.q?.trim().toLowerCase() ?? "";
  if (q) {
    filtered = filtered.filter(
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
    filtered = filtered.filter((c) => c.center?.city.toLowerCase() === cityNorm);
  }

  if (filters.language && filters.language.trim()) {
    const langNorm = filters.language.trim().toLowerCase();
    filtered = filtered.filter((c) =>
      c.languages.some((l) => l.toLowerCase() === langNorm),
    );
  }

  if (filters.backgroundCheckedOnly) {
    filtered = filtered.filter((c) => c.is_background_checked);
  }

  if (typeof filters.minExperience === "number" && filters.minExperience > 0) {
    filtered = filtered.filter(
      (c) => c.years_experience >= filters.minExperience!,
    );
  }

  return { caregivers: filtered, cities, languages };
}

async function discoverCaregiversLegacy(
  supabase: SupabaseClient,
  filters: CaregiverFilterParams,
): Promise<QueryResult<{ caregivers: CaregiverCardModel[]; cities: string[]; languages: string[] }>> {
  const [caregiversRes, cgBioRes] = await Promise.all([
    supabase
      .from("caregivers")
      .select(
        `id, center_id, display_name, title, bio, years_experience, certifications, languages,
         is_background_checked, is_active, created_at, updated_at,
         center:daycare_centers(id, name, city, state, is_24_7)`,
      )
      .eq("is_active", true)
      .eq("is_background_checked", true)
      .order("years_experience", { ascending: false })
      .limit(120),
    supabase
      .from("caregivers")
      .select("id, approved_bio")
      .eq("is_active", true)
      .eq("is_background_checked", true)
      .limit(120),
  ]);

  if (caregiversRes.error) {
    return {
      data: { caregivers: [], cities: [], languages: [] },
      error: "Unable to load verified caregivers right now. Please try again.",
    };
  }

  const approvedBioMap = new Map<string, string | null>();
  const canUsePreMigrationBioFallback = isMissingColumnError(cgBioRes.error);
  if (!cgBioRes.error && Array.isArray(cgBioRes.data)) {
    for (const r of cgBioRes.data) {
      approvedBioMap.set(
        String(r.id),
        typeof r.approved_bio === "string" ? r.approved_bio : null,
      );
    }
  }

  const list: CaregiverCardModel[] = (
    (caregiversRes.data ?? []) as unknown as Record<string, unknown>[]
  )
    .map((row) => {
      const id = String(row.id);
      return {
        ...(row as unknown as Omit<CaregiverCardModel, "center">),
        bio: !cgBioRes.error
          ? (approvedBioMap.get(id) ?? null)
          : canUsePreMigrationBioFallback
            ? (typeof row.bio === "string" ? row.bio : null)
            : null,
        center: unwrapRelation(
          row.center as CaregiverCardModel["center"] | CaregiverCardModel["center"][],
        ),
      };
    })
    .filter((c) => c.center !== null);

  return { data: applyCaregiverFilters(list, filters), error: null };
}

export async function discoverCaregivers(
  filters: CaregiverFilterParams = {},
): Promise<QueryResult<{ caregivers: CaregiverCardModel[]; cities: string[]; languages: string[] }>> {
  const supabase = await createClient();

  const [cgRes, centersRes] = await Promise.all([
    supabase
      .from("public_caregivers")
      .select(
        "id, center_id, display_name, title, bio, years_experience, certifications, languages",
      )
      .order("years_experience", { ascending: false })
      .limit(120),
    supabase
      .from("public_daycare_centers")
      .select("id, name, city, state, is_24_7")
      .limit(200),
  ]);

  if (isMissingRelationOrRpcError(cgRes.error)) {
    return await discoverCaregiversLegacy(supabase, filters);
  }

  if (cgRes.error) {
    return {
      data: { caregivers: [], cities: [], languages: [] },
      error: "Unable to load verified caregivers right now. Please try again.",
    };
  }

  const centerMap = new Map<
    string,
    NonNullable<CaregiverCardModel["center"]>
  >();
  for (const c of centersRes.data ?? []) {
    centerMap.set(String(c.id), {
      id: String(c.id),
      name: String(c.name),
      city: String(c.city),
      state: String(c.state),
      is_24_7: Boolean(c.is_24_7),
    });
  }

  const list: CaregiverCardModel[] = (
    (cgRes.data ?? []) as Array<Record<string, unknown>>
  )
    .map((row) => ({
      id: String(row.id),
      center_id: String(row.center_id),
      display_name: String(row.display_name),
      title: String(row.title),
      bio: typeof row.bio === "string" ? row.bio : null,
      years_experience: Number(row.years_experience ?? 0),
      certifications: Array.isArray(row.certifications)
        ? (row.certifications as string[])
        : [],
      languages: Array.isArray(row.languages) ? (row.languages as string[]) : [],
      is_background_checked: true,
      is_active: true,
      center: centerMap.get(String(row.center_id)) ?? null,
    }))
    .filter((c) => c.center !== null);

  return { data: applyCaregiverFilters(list, filters), error: null };
}

async function getCaregiverDetailLegacy(
  supabase: SupabaseClient,
  caregiverId: string,
): Promise<QueryResult<CaregiverDetailData | null>> {
  const [cgRes, cgBioRes] = await Promise.all([
    supabase
      .from("caregivers")
      .select(
        `id, center_id, display_name, title, bio, years_experience, certifications, languages,
         is_background_checked, is_active, created_at, updated_at,
         center:daycare_centers(id, name, city, state, is_24_7)`,
      )
      .eq("id", caregiverId)
      .eq("is_active", true)
      .eq("is_background_checked", true)
      .maybeSingle(),
    supabase
      .from("caregivers")
      .select("approved_bio")
      .eq("id", caregiverId)
      .maybeSingle(),
  ]);

  if (cgRes.error) {
    return {
      data: null,
      error: "Unable to load caregiver details right now. Please try again.",
    };
  }
  if (!cgRes.data) return { data: null, error: null };

  const row = cgRes.data as unknown as Record<string, unknown>;
  const canUsePreMigrationBioFallback = isMissingColumnError(cgBioRes.error);
  const caregiver: CaregiverCardModel = {
    ...(row as unknown as Omit<CaregiverCardModel, "center">),
    bio: !cgBioRes.error
      ? typeof cgBioRes.data?.approved_bio === "string"
        ? cgBioRes.data.approved_bio
        : null
      : canUsePreMigrationBioFallback
        ? typeof row.bio === "string"
          ? row.bio
          : null
        : null,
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

  return { data: { caregiver, centerPlansCount: count ?? 0 }, error: null };
}

export async function getCaregiverDetail(
  caregiverId: string,
): Promise<QueryResult<CaregiverDetailData | null>> {
  if (!isValidUuid(caregiverId)) {
    return { data: null, error: null };
  }

  const supabase = await createClient();
  const { data: cgRow, error: cgError } = await supabase
    .from("public_caregivers")
    .select(
      "id, center_id, display_name, title, bio, years_experience, certifications, languages",
    )
    .eq("id", caregiverId)
    .maybeSingle();

  if (isMissingRelationOrRpcError(cgError)) {
    return await getCaregiverDetailLegacy(supabase, caregiverId);
  }

  if (cgError) {
    return {
      data: null,
      error: "Unable to load caregiver details right now. Please try again.",
    };
  }

  if (!cgRow) return { data: null, error: null };

  const [centerRes, plansCountRes] = await Promise.all([
    supabase
      .from("public_daycare_centers")
      .select("id, name, city, state, is_24_7")
      .eq("id", cgRow.center_id)
      .maybeSingle(),
    supabase
      .from("public_pricing_plans")
      .select("id", { count: "exact", head: true })
      .eq("center_id", cgRow.center_id),
  ]);

  if (!centerRes.data) return { data: null, error: null };

  const caregiver: CaregiverCardModel = {
    id: String(cgRow.id),
    center_id: String(cgRow.center_id),
    display_name: String(cgRow.display_name),
    title: String(cgRow.title),
    bio: typeof cgRow.bio === "string" ? cgRow.bio : null,
    years_experience: Number(cgRow.years_experience ?? 0),
    certifications: Array.isArray(cgRow.certifications)
      ? (cgRow.certifications as string[])
      : [],
    languages: Array.isArray(cgRow.languages) ? (cgRow.languages as string[]) : [],
    is_background_checked: true,
    is_active: true,
    center: {
      id: String(centerRes.data.id),
      name: String(centerRes.data.name),
      city: String(centerRes.data.city),
      state: String(centerRes.data.state),
      is_24_7: Boolean(centerRes.data.is_24_7),
    },
  };

  return {
    data: { caregiver, centerPlansCount: plansCountRes.count ?? 0 },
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
      .select(BOOKING_SELECT_NO_CENTER)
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

  const rawRows = (bookingsRes.data ?? []) as unknown as Record<string, unknown>[];
  const centerMap = await fetchParentCenterMap(
    supabase,
    rawRows.map((r) => String(r.center_id)),
  );

  return {
    data: rawRows.map((row) => {
      const item = normalizeBookingRow(row, centerMap);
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
): Promise<
  QueryResult<{ booking: BookingListItem; existingReviewId: string | null } | null>
> {
  if (!isValidUuid(bookingId)) {
    return { data: null, error: null };
  }

  const supabase = await createClient();
  const [bookingRes, reviewRes, paymentsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select(BOOKING_SELECT_NO_CENTER)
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

  const rawBooking = bookingRes.data as unknown as Record<string, unknown>;
  const centerMap = await fetchParentCenterMap(supabase, [
    String(rawBooking.center_id),
  ]);

  const paymentRows = (
    !paymentsRes.error && paymentsRes.data ? paymentsRes.data : []
  ) as Array<{
    id: string;
    payment_status: DemoPaymentSummary["payment_status"];
    transaction_reference: string;
    amount_cents: number;
    currency: string;
    paid_at: string | null;
    created_at: string;
  }>;
  const preferredPayment =
    paymentRows.find((p) => p.payment_status === "successful") ??
    paymentRows[0] ??
    null;

  const booking = normalizeBookingRow(rawBooking, centerMap);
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
      PricingPlanRecord & {
        center: { id: string; name: string; city: string; state: string } | null;
      }
    >;
  }>
> {
  const supabase = await createClient();

  const [subsRes, childrenRes, viewPlansRes, paymentMaps] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(SUBSCRIPTION_SELECT_NO_CENTER)
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("children")
      .select("id, parent_id, first_name, age_group, created_at, updated_at")
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false }),
    supabase
      .from("public_pricing_plans")
      .select(
        "id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month",
      )
      .eq("billing_unit", "monthly")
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

  let monthlyPlans: Array<
    PricingPlanRecord & {
      center: { id: string; name: string; city: string; state: string } | null;
    }
  > = [];

  if (isMissingRelationOrRpcError(viewPlansRes.error)) {
    const legacyPlansRes = await supabase
      .from("pricing_plans")
      .select(
        `id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month, is_active,
         center:daycare_centers(id, name, city, state)`,
      )
      .eq("billing_unit", "monthly")
      .eq("is_active", true)
      .order("price_cents", { ascending: true })
      .limit(100);

    monthlyPlans = (
      (legacyPlansRes.data ?? []) as unknown as Record<string, unknown>[]
    )
      .map((row) => ({
        ...(row as unknown as PricingPlanRecord),
        center: unwrapRelation(
          row.center as
            | { id: string; name: string; city: string; state: string }
            | { id: string; name: string; city: string; state: string }[],
        ),
      }))
      .filter((p) => p.center !== null);
  } else {
    const planRows = (viewPlansRes.data ?? []) as PricingPlanRecord[];
    const planCenterIds = Array.from(new Set(planRows.map((p) => p.center_id)));
    const publicCenterMap = new Map<
      string,
      { id: string; name: string; city: string; state: string }
    >();
    if (planCenterIds.length > 0) {
      const { data: pubCenters } = await supabase
        .from("public_daycare_centers")
        .select("id, name, city, state")
        .in("id", planCenterIds);

      for (const pc of pubCenters ?? []) {
        publicCenterMap.set(String(pc.id), {
          id: String(pc.id),
          name: String(pc.name),
          city: String(pc.city),
          state: String(pc.state),
        });
      }
    }
    monthlyPlans = planRows
      .map((p) => ({
        ...p,
        is_active: true,
        center: publicCenterMap.get(p.center_id) ?? null,
      }))
      .filter((p) => p.center !== null);
  }

  const subRows = (subsRes.data ?? []) as unknown as Record<string, unknown>[];
  const subCenterMap = await fetchParentCenterMap(
    supabase,
    subRows.map((r) => String(r.center_id)),
  );

  return {
    data: {
      subscriptions: subRows.map((row) => {
        const sub = normalizeSubscriptionRow(row, subCenterMap);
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
      .select(SUBSCRIPTION_SELECT_NO_CENTER)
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

  const rawSub = subRes.data as unknown as Record<string, unknown>;
  const centerMap = await fetchParentCenterMap(supabase, [
    String(rawSub.center_id),
  ]);
  const sub = normalizeSubscriptionRow(rawSub, centerMap);

  const paymentRows = (
    !paymentsRes.error && paymentsRes.data ? paymentsRes.data : []
  ) as Array<{
    id: string;
    payment_status: DemoPaymentSummary["payment_status"];
    transaction_reference: string;
    amount_cents: number;
    currency: string;
    paid_at: string | null;
    created_at: string;
  }>;
  const preferredPayment =
    paymentRows.find((p) => p.payment_status === "successful") ??
    paymentRows[0] ??
    null;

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

  const [reviewsRes, completedRes, revModRes] = await Promise.all([
    supabase
      .from("reviews")
      .select(
        "id, booking_id, parent_id, center_id, rating, comment, is_published, created_at, updated_at",
      )
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("bookings")
      .select("id, center_id, starts_at, ends_at, child:children(first_name)")
      .eq("parent_id", parentId)
      .eq("status", "completed")
      .order("ends_at", { ascending: false })
      .limit(100),
    supabase
      .from("reviews")
      .select("id, moderation_status, moderation_notes, moderated_at")
      .eq("parent_id", parentId)
      .limit(100),
  ]);

  if (reviewsRes.error || completedRes.error) {
    return {
      data: { reviews: [], eligibleBookings: [] },
      error: "Unable to load reviews right now. Please try again.",
    };
  }

  const rawReviews = (reviewsRes.data ?? []) as unknown as Record<string, unknown>[];
  const rawCompleted = (completedRes.data ?? []) as unknown as Record<
    string,
    unknown
  >[];

  const centerMap = await fetchParentCenterMap(supabase, [
    ...rawReviews.map((r) => String(r.center_id)),
    ...rawCompleted.map((b) => String(b.center_id)),
  ]);

  const revModMap = new Map<string, Record<string, unknown>>();
  if (!revModRes.error && Array.isArray(revModRes.data)) {
    for (const m of revModRes.data as Array<Record<string, unknown>>) {
      revModMap.set(String(m.id), m);
    }
  }

  const reviews: ParentReviewRecord[] = rawReviews.map((row) => {
    const id = String(row.id);
    const mod = revModMap.get(id);
    const cRef = centerMap.get(String(row.center_id)) ?? null;
    return {
      ...(row as unknown as Omit<ParentReviewRecord, "center">),
      ...(mod
        ? {
            moderation_status:
              mod.moderation_status as ParentReviewRecord["moderation_status"],
            moderation_notes:
              typeof mod.moderation_notes === "string"
                ? mod.moderation_notes
                : null,
            moderated_at:
              typeof mod.moderated_at === "string" ? mod.moderated_at : null,
          }
        : {}),
      center: cRef
        ? { id: cRef.id, name: cRef.name, city: cRef.city, state: cRef.state }
        : null,
    };
  });

  const reviewedBookingIds = new Set(reviews.map((r) => r.booking_id));
  const eligibleBookings: EligibleReviewBooking[] = rawCompleted
    .filter((b) => !reviewedBookingIds.has(String(b.id)))
    .map((b) => {
      const cRef = centerMap.get(String(b.center_id)) ?? null;
      return {
        id: String(b.id),
        center_id: String(b.center_id),
        starts_at: String(b.starts_at),
        ends_at: String(b.ends_at),
        child: unwrapRelation(
          b.child as EligibleReviewBooking["child"] | EligibleReviewBooking["child"][],
        ),
        center: cRef
          ? { id: cRef.id, name: cRef.name, city: cRef.city, state: cRef.state }
          : null,
      };
    });

  return { data: { reviews, eligibleBookings }, error: null };
}

export async function getParentPayments(
  parentId: string,
): Promise<QueryResult<{ payments: ParentPaymentListItem[]; schemaPending: boolean }>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(PAYMENT_SELECT_NO_CENTER)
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

  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const centerMap = await fetchParentCenterMap(
    supabase,
    rows.map((r) => String(r.center_id)),
  );

  return {
    data: {
      payments: rows.map((row) => normalizeParentPaymentRow(row, centerMap)),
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
    .select(PAYMENT_SELECT_NO_CENTER)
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

  const rawPayment = data as unknown as Record<string, unknown>;
  const centerMap = await fetchParentCenterMap(supabase, [
    String(rawPayment.center_id),
  ]);

  return {
    data: normalizeParentPaymentRow(rawPayment, centerMap),
    error: null,
  };
}
