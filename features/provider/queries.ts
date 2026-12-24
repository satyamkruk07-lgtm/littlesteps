import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/parent/validation";
import type { ProviderProfileRecord } from "@/types/auth";
import type {
  DaycareCenterSummary,
  NotificationRecord,
  QueryResult,
} from "@/types/parent";
import type {
  ProviderAvailabilitySlotRow,
  ProviderBookingRow,
  ProviderCaregiverRow,
  ProviderDocumentRecord,
  ProviderOverviewData,
  ProviderPaymentSummary,
  ProviderPricingPlanRow,
  ProviderReviewRow,
  ProviderSubscriptionRow,
} from "@/types/provider";

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

const CENTER_COLUMNS =
  "id, provider_id, name, slug, description, address_line1, address_line2, city, state, postal_code, country, latitude, longitude, is_24_7, min_age_months, max_age_months, total_capacity, is_published, contact_phone, contact_email, created_at, updated_at";

const BOOKING_SELECT = `
  id, parent_id, child_id, center_id, slot_id, pricing_plan_id, subscription_id,
  booking_type, status, payment_status, post_completion_contact_authorized,
  starts_at, ends_at, total_price_cents, currency, parent_notes, provider_notes,
  status_changed_at, created_at, updated_at,
  child:children(id, first_name, age_group),
  center:daycare_centers(id, name, city, state),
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

function normalizeBooking(row: Record<string, unknown>): ProviderBookingRow {
  return {
    ...(row as unknown as Omit<ProviderBookingRow, "child" | "center" | "pricing_plan">),
    child: unwrapRelation(
      row.child as ProviderBookingRow["child"] | ProviderBookingRow["child"][],
    ),
    center: unwrapRelation(
      row.center as ProviderBookingRow["center"] | ProviderBookingRow["center"][],
    ),
    pricing_plan: unwrapRelation(
      row.pricing_plan as
        | ProviderBookingRow["pricing_plan"]
        | ProviderBookingRow["pricing_plan"][],
    ),
  };
}

function normalizeSubscription(row: Record<string, unknown>): ProviderSubscriptionRow {
  return {
    ...(row as unknown as Omit<
      ProviderSubscriptionRow,
      "child" | "center" | "pricing_plan"
    >),
    child: unwrapRelation(
      row.child as ProviderSubscriptionRow["child"] | ProviderSubscriptionRow["child"][],
    ),
    center: unwrapRelation(
      row.center as
        | ProviderSubscriptionRow["center"]
        | ProviderSubscriptionRow["center"][],
    ),
    pricing_plan: unwrapRelation(
      row.pricing_plan as
        | ProviderSubscriptionRow["pricing_plan"]
        | ProviderSubscriptionRow["pricing_plan"][],
    ),
  };
}

async function fetchProviderLatestPayments(centerIds: string[]): Promise<{
  byBookingId: Map<string, ProviderPaymentSummary>;
  bySubscriptionId: Map<string, ProviderPaymentSummary>;
}> {
  const byBookingId = new Map<string, ProviderPaymentSummary>();
  const bySubscriptionId = new Map<string, ProviderPaymentSummary>();
  if (centerIds.length === 0) return { byBookingId, bySubscriptionId };

  const supabase = await createClient();
  // Read strictly via the scoped get_provider_payment_summaries RPC (excludes user_id,
  // idempotency_key, failure_reason, and enforces owns_center(center_id)).
  const { data, error } = await supabase.rpc("get_provider_payment_summaries", {
    p_center_ids: centerIds,
  });

  if (error || !data) return { byBookingId, bySubscriptionId };

  for (const row of data as Array<Record<string, unknown>>) {
    const summary: ProviderPaymentSummary = {
      id: String(row.id),
      booking_id: row.booking_id ? String(row.booking_id) : null,
      subscription_id: row.subscription_id ? String(row.subscription_id) : null,
      payment_status: row.payment_status as ProviderPaymentSummary["payment_status"],
      payment_mode: "demo",
      transaction_reference: String(row.transaction_reference),
      amount_cents: Number(row.amount_cents),
      currency: String(row.currency),
      paid_at: row.paid_at ? String(row.paid_at) : null,
      created_at: String(row.created_at),
    };

    if (summary.booking_id) {
      const existing = byBookingId.get(summary.booking_id);
      if (
        !existing ||
        (existing.payment_status !== "successful" && summary.payment_status === "successful")
      ) {
        byBookingId.set(summary.booking_id, summary);
      }
    }
    if (summary.subscription_id) {
      const existing = bySubscriptionId.get(summary.subscription_id);
      if (
        !existing ||
        (existing.payment_status !== "successful" && summary.payment_status === "successful")
      ) {
        bySubscriptionId.set(summary.subscription_id, summary);
      }
    }
  }

  return { byBookingId, bySubscriptionId };
}

export async function getOwnProviderProfile(
  userId: string,
): Promise<ProviderProfileRecord | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("provider_profiles")
    .select(
      "id, user_id, organization_name, bio, license_number, verification_status, verified_at, rejection_reason, created_at, updated_at",
    )
    .eq("user_id", userId)
    .maybeSingle();

  return (data as ProviderProfileRecord | null) ?? null;
}

export async function getProviderUnreadCount(userId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_read", false);

  if (error || typeof count !== "number") return 0;
  return count;
}

export async function getProviderCenters(
  providerId: string,
): Promise<QueryResult<DaycareCenterSummary[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daycare_centers")
    .select(CENTER_COLUMNS)
    .eq("provider_id", providerId)
    .order("created_at", { ascending: false });

  if (error) {
    return {
      data: [],
      error: "Unable to load your daycare centres right now. Please try again.",
    };
  }
  return { data: (data ?? []) as DaycareCenterSummary[], error: null };
}

export async function getProviderCenterById(
  centerId: string,
  providerId: string,
): Promise<QueryResult<DaycareCenterSummary | null>> {
  if (!isValidUuid(centerId)) return { data: null, error: null };
  const supabase = await createClient();
  const [centerRes, modRes, svcRes] = await Promise.all([
    supabase
      .from("daycare_centers")
      .select(CENTER_COLUMNS)
      .eq("id", centerId)
      .eq("provider_id", providerId)
      .maybeSingle(),
    supabase
      .from("daycare_centers")
      .select("approved_description, description_moderation_status, description_rejection_reason")
      .eq("id", centerId)
      .eq("provider_id", providerId)
      .maybeSingle(),
    supabase
      .from("daycare_centers")
      .select(
        "offers_day_care, offers_night_care, offers_emergency_care, day_start_time, day_end_time, night_start_time, night_end_time, emergency_contact_note",
      )
      .eq("id", centerId)
      .eq("provider_id", providerId)
      .maybeSingle(),
  ]);

  if (centerRes.error) {
    return {
      data: null,
      error: "Unable to load daycare centre details right now.",
    };
  }
  if (!centerRes.data) return { data: null, error: null };
  const mod = !modRes.error && modRes.data ? modRes.data : null;
  const svc = !svcRes.error && svcRes.data ? svcRes.data : null;
  return {
    data: {
      ...(centerRes.data as DaycareCenterSummary),
      ...(mod
        ? {
            approved_description:
              typeof mod.approved_description === "string"
                ? mod.approved_description
                : null,
            description_moderation_status: mod.description_moderation_status,
            description_rejection_reason:
              typeof mod.description_rejection_reason === "string"
                ? mod.description_rejection_reason
                : null,
          }
        : {}),
      ...(svc
        ? {
            offers_day_care: Boolean(svc.offers_day_care),
            offers_night_care: Boolean(svc.offers_night_care),
            offers_emergency_care: Boolean(svc.offers_emergency_care),
            day_start_time: svc.day_start_time ?? null,
            day_end_time: svc.day_end_time ?? null,
            night_start_time: svc.night_start_time ?? null,
            night_end_time: svc.night_end_time ?? null,
            emergency_contact_note: svc.emergency_contact_note ?? null,
          }
        : {}),
    },
    error: null,
  };
}

export async function getProviderOverviewData(
  userId: string,
  providerProfile: ProviderProfileRecord | null,
): Promise<QueryResult<ProviderOverviewData>> {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [notifsRes, unreadRes] = await Promise.all([
    supabase
      .from("notifications")
      .select(
        "id, user_id, type, title, body, related_booking_id, related_center_id, is_read, read_at, created_at, updated_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_read", false),
  ]);

  if (!providerProfile) {
    return {
      data: {
        providerProfile: null,
        stats: {
          totalCenters: 0,
          publishedCenters: 0,
          pendingApprovalCenters: 0,
          upcomingBookings: 0,
          pendingBookingRequests: 0,
          activeCaregivers: 0,
          openUpcomingSlots: 0,
          totalSlotSpotsLeft: 0,
          pendingDocuments: 0,
          unreadNotifications: unreadRes.count ?? 0,
        },
        recentBookings: [],
        recentNotifications: (notifsRes.data ?? []) as NotificationRecord[],
        centers: [],
        documentsCount: 0,
      },
      error: notifsRes.error ? "Unable to load recent notifications." : null,
    };
  }

  const [centersRes, docsRes] = await Promise.all([
    supabase
      .from("daycare_centers")
      .select(CENTER_COLUMNS)
      .eq("provider_id", providerProfile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("provider_documents")
      .select("id, verification_status")
      .eq("provider_id", providerProfile.id),
  ]);

  const centers = (centersRes.data ?? []) as DaycareCenterSummary[];
  const docs = (docsRes.data ?? []) as Array<{ id: string; verification_status: string }>;
  const centerIds = centers.map((c) => c.id);

  let upcomingBookings = 0;
  let pendingBookingRequests = 0;
  let activeCaregivers = 0;
  let openUpcomingSlots = 0;
  let totalSlotSpotsLeft = 0;
  let recentBookings: ProviderBookingRow[] = [];

  if (centerIds.length > 0) {
    const [bookingsCountRes, pendingRes, caregiversCountRes, slotsRes, recentBookingsRes] =
      await Promise.all([
        supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .in("center_id", centerIds)
          .in("status", ["requested", "accepted"])
          .gte("ends_at", nowIso),
        supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .in("center_id", centerIds)
          .eq("status", "requested"),
        supabase
          .from("caregivers")
          .select("id", { count: "exact", head: true })
          .in("center_id", centerIds)
          .eq("is_active", true),
        supabase
          .from("availability_slots")
          .select("capacity, booked_count")
          .in("center_id", centerIds)
          .eq("is_active", true)
          .gte("starts_at", nowIso),
        supabase
          .from("bookings")
          .select(BOOKING_SELECT)
          .in("center_id", centerIds)
          .order("created_at", { ascending: false })
          .limit(5),
      ]);

    upcomingBookings = bookingsCountRes.count ?? 0;
    pendingBookingRequests = pendingRes.count ?? 0;
    activeCaregivers = caregiversCountRes.count ?? 0;

    for (const s of slotsRes.data ?? []) {
      const left = Math.max(0, s.capacity - s.booked_count);
      if (left > 0) {
        openUpcomingSlots += 1;
        totalSlotSpotsLeft += left;
      }
    }

    recentBookings = (
      (recentBookingsRes.data ?? []) as unknown as Record<string, unknown>[]
    ).map(normalizeBooking);
  }

  const publishedCenters = centers.filter((c) => c.is_published).length;
  const pendingApprovalCenters =
    providerProfile.verification_status === "approved"
      ? 0
      : centers.length - publishedCenters;

  return {
    data: {
      providerProfile,
      stats: {
        totalCenters: centers.length,
        publishedCenters,
        pendingApprovalCenters,
        upcomingBookings,
        pendingBookingRequests,
        activeCaregivers,
        openUpcomingSlots,
        totalSlotSpotsLeft,
        pendingDocuments: docs.filter(
          (d) => d.verification_status === "pending" || d.verification_status === "under_review",
        ).length,
        unreadNotifications: unreadRes.count ?? 0,
      },
      recentBookings,
      recentNotifications: (notifsRes.data ?? []) as NotificationRecord[],
      centers,
      documentsCount: docs.length,
    },
    error: centersRes.error ?? docsRes.error ? "Some overview data could not be loaded." : null,
  };
}

export async function getProviderDocumentsPageData(
  providerId: string,
): Promise<
  QueryResult<{
    documents: ProviderDocumentRecord[];
    centers: Array<{ id: string; name: string }>;
    caregivers: Array<{ id: string; display_name: string; center_id: string }>;
  }>
> {
  const supabase = await createClient();
  const baseDocsCols =
    "id, provider_id, center_id, caregiver_id, document_type, storage_bucket, storage_path, original_filename, mime_type, file_size_bytes, verification_status, reviewed_by, reviewed_at, reviewer_notes, expires_at, created_at, updated_at";
  const extDocsCols = `${baseDocsCols}, certification_category, document_number, issuing_authority, issued_at, certification_status, malware_scan_status, metadata_stripped`;

  const [initialDocsRes, centersRes] = await Promise.all([
    supabase
      .from("provider_documents")
      .select(extDocsCols)
      .eq("provider_id", providerId)
      .order("created_at", { ascending: false }),
    supabase
      .from("daycare_centers")
      .select("id, name")
      .eq("provider_id", providerId)
      .order("name", { ascending: true }),
  ]);

  let docsData = (initialDocsRes.data ?? []) as unknown as ProviderDocumentRecord[];
  let docsError = initialDocsRes.error;
  if (
    docsError &&
    (docsError.code === "42703" || docsError.message.toLowerCase().includes("column"))
  ) {
    const fallback = await supabase
      .from("provider_documents")
      .select(baseDocsCols)
      .eq("provider_id", providerId)
      .order("created_at", { ascending: false });
    docsData = (fallback.data ?? []) as unknown as ProviderDocumentRecord[];
    docsError = fallback.error;
  }

  const centers = (centersRes.data ?? []) as Array<{ id: string; name: string }>;
  let caregivers: Array<{ id: string; display_name: string; center_id: string }> = [];

  if (centers.length > 0) {
    const cgRes = await supabase
      .from("caregivers")
      .select("id, display_name, center_id")
      .in(
        "center_id",
        centers.map((c) => c.id),
      )
      .order("display_name", { ascending: true });
    caregivers = (cgRes.data ?? []) as typeof caregivers;
  }

  if (docsError) {
    return {
      data: { documents: [], centers, caregivers },
      error: "Unable to load verification documents right now.",
    };
  }

  return {
    data: {
      documents: docsData,
      centers,
      caregivers,
    },
    error: null,
  };
}

export async function getProviderCaregiversPageData(
  providerId: string,
): Promise<
  QueryResult<{
    caregivers: ProviderCaregiverRow[];
    centers: Array<{ id: string; name: string; city: string }>;
  }>
> {
  const supabase = await createClient();
  const { data: centersData, error: centersError } = await supabase
    .from("daycare_centers")
    .select("id, name, city")
    .eq("provider_id", providerId)
    .order("name", { ascending: true });

  if (centersError) {
    return {
      data: { caregivers: [], centers: [] },
      error: "Unable to load centres for caregiver management.",
    };
  }

  const centers = (centersData ?? []) as Array<{ id: string; name: string; city: string }>;
  if (centers.length === 0) {
    return { data: { caregivers: [], centers: [] }, error: null };
  }

  const [cgRes, cgModRes] = await Promise.all([
    supabase
      .from("caregivers")
      .select(
        `id, center_id, display_name, title, bio, years_experience, certifications, languages,
         is_background_checked, is_active, created_at, updated_at,
         center:daycare_centers(id, name, city, state, is_published)`,
      )
      .in(
        "center_id",
        centers.map((c) => c.id),
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("caregivers")
      .select("id, approved_bio, bio_moderation_status, bio_rejection_reason")
      .in(
        "center_id",
        centers.map((c) => c.id),
      ),
  ]);

  const { data, error } = cgRes;
  if (error) {
    return {
      data: { caregivers: [], centers },
      error: "Unable to load caregivers right now.",
    };
  }

  const cgModMap = new Map<string, Record<string, unknown>>();
  if (!cgModRes.error && Array.isArray(cgModRes.data)) {
    for (const m of cgModRes.data as Array<Record<string, unknown>>) {
      cgModMap.set(String(m.id), m);
    }
  }

  const caregivers: ProviderCaregiverRow[] = (
    (data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => {
    const id = String(row.id);
    const mod = cgModMap.get(id);
    return {
      ...(row as unknown as Omit<ProviderCaregiverRow, "center">),
      ...(mod
        ? {
            approved_bio:
              typeof mod.approved_bio === "string" ? mod.approved_bio : null,
            bio_moderation_status: mod.bio_moderation_status as ProviderCaregiverRow["bio_moderation_status"],
            bio_rejection_reason:
              typeof mod.bio_rejection_reason === "string"
                ? mod.bio_rejection_reason
                : null,
          }
        : {}),
      center: unwrapRelation(
        row.center as ProviderCaregiverRow["center"] | ProviderCaregiverRow["center"][],
      ),
    };
  });

  return { data: { caregivers, centers }, error: null };
}

export async function getProviderPricingPageData(
  providerId: string,
): Promise<
  QueryResult<{
    plans: ProviderPricingPlanRow[];
    centers: Array<{ id: string; name: string; city: string }>;
  }>
> {
  const supabase = await createClient();
  const { data: centersData, error: centersError } = await supabase
    .from("daycare_centers")
    .select("id, name, city")
    .eq("provider_id", providerId)
    .order("name", { ascending: true });

  if (centersError) {
    return {
      data: { plans: [], centers: [] },
      error: "Unable to load centres for pricing management.",
    };
  }

  const centers = (centersData ?? []) as Array<{ id: string; name: string; city: string }>;
  if (centers.length === 0) {
    return { data: { plans: [], centers: [] }, error: null };
  }

  const centerIds = centers.map((c) => c.id);
  const [plansRes, bookingRefsRes, subRefsRes] = await Promise.all([
    supabase
      .from("pricing_plans")
      .select(
        `id, center_id, name, billing_unit, price_cents, currency, age_group, included_hours_per_month, is_active,
         center:daycare_centers(id, name, city, state)`,
      )
      .in("center_id", centerIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("bookings")
      .select("pricing_plan_id")
      .in("center_id", centerIds),
    supabase
      .from("subscriptions")
      .select("pricing_plan_id")
      .in("center_id", centerIds),
  ]);

  if (plansRes.error) {
    return {
      data: { plans: [], centers },
      error: "Unable to load pricing plans right now.",
    };
  }

  const bookingCounts = new Map<string, number>();
  for (const row of bookingRefsRes.data ?? []) {
    bookingCounts.set(
      row.pricing_plan_id,
      (bookingCounts.get(row.pricing_plan_id) ?? 0) + 1,
    );
  }

  const subCounts = new Map<string, number>();
  for (const row of subRefsRes.data ?? []) {
    subCounts.set(
      row.pricing_plan_id,
      (subCounts.get(row.pricing_plan_id) ?? 0) + 1,
    );
  }

  const plans: ProviderPricingPlanRow[] = (
    (plansRes.data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as Omit<
      ProviderPricingPlanRow,
      "center" | "booking_ref_count" | "subscription_ref_count"
    >),
    center: unwrapRelation(
      row.center as ProviderPricingPlanRow["center"] | ProviderPricingPlanRow["center"][],
    ),
    booking_ref_count: bookingCounts.get(String(row.id)) ?? 0,
    subscription_ref_count: subCounts.get(String(row.id)) ?? 0,
  }));

  return { data: { plans, centers }, error: null };
}

export async function getProviderAvailabilityPageData(
  providerId: string,
): Promise<
  QueryResult<{
    slots: ProviderAvailabilitySlotRow[];
    centers: Array<{
      id: string;
      name: string;
      city: string;
      total_capacity: number;
      is_published: boolean;
    }>;
  }>
> {
  const supabase = await createClient();
  const { data: centersData, error: centersError } = await supabase
    .from("daycare_centers")
    .select("id, name, city, total_capacity, is_published")
    .eq("provider_id", providerId)
    .order("name", { ascending: true });

  if (centersError) {
    return {
      data: { slots: [], centers: [] },
      error: "Unable to load centres for availability management.",
    };
  }

  const centers = (centersData ?? []) as Array<{
    id: string;
    name: string;
    city: string;
    total_capacity: number;
    is_published: boolean;
  }>;
  if (centers.length === 0) {
    return { data: { slots: [], centers: [] }, error: null };
  }

  const { data, error } = await supabase
    .from("availability_slots")
    .select(
      `id, center_id, slot_type, starts_at, ends_at, capacity, booked_count, is_active,
       center:daycare_centers(id, name, city, total_capacity)`,
    )
    .in(
      "center_id",
      centers.map((c) => c.id),
    )
    .order("starts_at", { ascending: true })
    .limit(400);

  if (error) {
    return {
      data: { slots: [], centers },
      error: "Unable to load availability slots right now.",
    };
  }

  const slots: ProviderAvailabilitySlotRow[] = (
    (data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as Omit<ProviderAvailabilitySlotRow, "center">),
    center: unwrapRelation(
      row.center as
        | ProviderAvailabilitySlotRow["center"]
        | ProviderAvailabilitySlotRow["center"][],
    ),
  }));

  return { data: { slots, centers }, error: null };
}

export async function getProviderBookings(
  providerId: string,
): Promise<QueryResult<ProviderBookingRow[]>> {
  const supabase = await createClient();
  const { data: centersData } = await supabase
    .from("daycare_centers")
    .select("id")
    .eq("provider_id", providerId);

  const centerIds = (centersData ?? []).map((c) => c.id);
  if (centerIds.length === 0) {
    return { data: [], error: null };
  }

  const [bookingsRes, paymentMaps] = await Promise.all([
    supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .in("center_id", centerIds)
      .order("created_at", { ascending: false })
      .limit(150),
    fetchProviderLatestPayments(centerIds),
  ]);

  if (bookingsRes.error) {
    return {
      data: [],
      error: "Unable to load booking requests right now.",
    };
  }

  return {
    data: ((bookingsRes.data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
      const booking = normalizeBooking(row);
      return {
        ...booking,
        latest_payment: paymentMaps.byBookingId.get(booking.id) ?? null,
      };
    }),
    error: null,
  };
}

export async function getProviderBookingDetail(
  bookingId: string,
  providerId: string,
): Promise<QueryResult<ProviderBookingRow | null>> {
  if (!isValidUuid(bookingId)) return { data: null, error: null };
  const supabase = await createClient();

  const { data: centersData } = await supabase
    .from("daycare_centers")
    .select("id")
    .eq("provider_id", providerId);

  const centerIds = (centersData ?? []).map((c) => c.id);
  if (centerIds.length === 0) return { data: null, error: null };

  const [bookingRes, paymentMaps] = await Promise.all([
    supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("id", bookingId)
      .in("center_id", centerIds)
      .maybeSingle(),
    fetchProviderLatestPayments(centerIds),
  ]);

  if (bookingRes.error) {
    return { data: null, error: "Unable to load booking details right now." };
  }
  if (!bookingRes.data) return { data: null, error: null };

  const booking = normalizeBooking(bookingRes.data as unknown as Record<string, unknown>);
  booking.latest_payment = paymentMaps.byBookingId.get(booking.id) ?? null;

  return {
    data: booking,
    error: null,
  };
}

export async function getProviderSubscriptions(
  providerId: string,
): Promise<QueryResult<ProviderSubscriptionRow[]>> {
  const supabase = await createClient();
  const { data: centersData } = await supabase
    .from("daycare_centers")
    .select("id")
    .eq("provider_id", providerId);

  const centerIds = (centersData ?? []).map((c) => c.id);
  if (centerIds.length === 0) {
    return { data: [], error: null };
  }

  const [subsRes, paymentMaps] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(SUBSCRIPTION_SELECT)
      .in("center_id", centerIds)
      .order("created_at", { ascending: false })
      .limit(150),
    fetchProviderLatestPayments(centerIds),
  ]);

  if (subsRes.error) {
    return {
      data: [],
      error: "Unable to load subscriptions right now.",
    };
  }

  return {
    data: ((subsRes.data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
      const sub = normalizeSubscription(row);
      return {
        ...sub,
        latest_payment: paymentMaps.bySubscriptionId.get(sub.id) ?? null,
      };
    }),
    error: null,
  };
}

export async function getProviderReviews(
  providerId: string,
): Promise<QueryResult<ProviderReviewRow[]>> {
  const supabase = await createClient();
  const { data: centersData } = await supabase
    .from("daycare_centers")
    .select("id")
    .eq("provider_id", providerId);

  const centerIds = (centersData ?? []).map((c) => c.id);
  if (centerIds.length === 0) {
    return { data: [], error: null };
  }

  const { data, error } = await supabase
    .from("reviews")
    .select(
      `id, booking_id, center_id, rating, comment, is_published, created_at, updated_at,
       center:daycare_centers(id, name, city, state)`,
    )
    .in("center_id", centerIds)
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    return { data: [], error: "Unable to load reviews right now." };
  }

  return {
    data: ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
      ...(row as unknown as Omit<ProviderReviewRow, "center">),
      center: unwrapRelation(
        row.center as ProviderReviewRow["center"] | ProviderReviewRow["center"][],
      ),
    })),
    error: null,
  };
}

export async function getProviderNotifications(
  userId: string,
): Promise<QueryResult<NotificationRecord[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id, user_id, type, title, body, related_booking_id, related_center_id, is_read, read_at, created_at, updated_at",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    return { data: [], error: "Unable to load notifications right now." };
  }

  return { data: (data ?? []) as NotificationRecord[], error: null };
}
