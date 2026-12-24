import "server-only";
import { io } from "next/cache";
import {
  computeConversionRatePercent,
  computeSubscriptionAdoptionPercent,
  computeUtilizationPercent,
  normalizeDateWindow,
  type AdminKpiAnalytics,
} from "@/lib/admin/analytics-core";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/parent/validation";
import type {
  AdminBookingModerationNoteRow,
  AdminBookingRow,
  AdminCaregiverRow,
  AdminCenterRow,
  AdminDocumentRow,
  AdminNotificationRow,
  AdminNotificationTargetUser,
  AdminOverviewData,
  AdminPaymentFilterStatus,
  AdminPaymentRow,
  AdminPaymentsPageData,
  AdminPricingPlanRow,
  AdminProviderDetailData,
  AdminProviderListRow,
  AdminReportsData,
  AdminReviewRow,
  AdminSubscriptionRow,
  AdminUserDetailData,
  AdminUserListRow,
} from "@/types/admin";
import type { ProviderProfileRecord, UserProfileRecord, VerificationStatus } from "@/types/auth";
import type {
  BookingStatus,
  ChildRecord,
  DaycareCenterSummary,
  PricingPlanRecord,
  QueryResult,
  SubscriptionStatus,
} from "@/types/parent";
import type { DocumentType, ProviderDocumentRecord } from "@/types/provider";

function unwrap<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

const BOOKING_SELECT = `
  id, parent_id, child_id, center_id, slot_id, pricing_plan_id, subscription_id,
  booking_type, status, payment_status, post_completion_contact_authorized,
  starts_at, ends_at, total_price_cents, currency, parent_notes, provider_notes,
  status_changed_at, created_at, updated_at,
  parent:profiles(id, full_name),
  child:children(id, first_name, age_group),
  center:daycare_centers(id, name, city, state, provider:provider_profiles(id, organization_name)),
  pricing_plan:pricing_plans(id, name, billing_unit)
`;

const SUBSCRIPTION_SELECT = `
  id, parent_id, child_id, center_id, pricing_plan_id, status, payment_status,
  monthly_price_cents, currency, current_period_start, current_period_end,
  approved_at, approval_notes, cancelled_at, cancellation_reason, created_at, updated_at,
  parent:profiles(id, full_name),
  child:children(id, first_name, age_group),
  center:daycare_centers(id, name, city, state),
  pricing_plan:pricing_plans(id, name, included_hours_per_month)
`;

function normalizeBooking(row: Record<string, unknown>): AdminBookingRow {
  const rawCenter = unwrap(row.center as Record<string, unknown> | Record<string, unknown>[] | null);
  const center = rawCenter
    ? {
        id: String(rawCenter.id),
        name: String(rawCenter.name),
        city: String(rawCenter.city),
        state: String(rawCenter.state),
        provider: unwrap(
          rawCenter.provider as
            | { id: string; organization_name: string }
            | { id: string; organization_name: string }[],
        ),
      }
    : null;

  return {
    ...(row as unknown as Omit<
      AdminBookingRow,
      "parent" | "child" | "center" | "pricing_plan"
    >),
    parent: unwrap(row.parent as AdminBookingRow["parent"] | AdminBookingRow["parent"][]),
    child: unwrap(row.child as AdminBookingRow["child"] | AdminBookingRow["child"][]),
    center,
    pricing_plan: unwrap(
      row.pricing_plan as AdminBookingRow["pricing_plan"] | AdminBookingRow["pricing_plan"][],
    ),
  };
}

function normalizeSubscription(row: Record<string, unknown>): AdminSubscriptionRow {
  return {
    ...(row as unknown as Omit<
      AdminSubscriptionRow,
      "parent" | "child" | "center" | "pricing_plan"
    >),
    parent: unwrap(
      row.parent as AdminSubscriptionRow["parent"] | AdminSubscriptionRow["parent"][],
    ),
    child: unwrap(
      row.child as AdminSubscriptionRow["child"] | AdminSubscriptionRow["child"][],
    ),
    center: unwrap(
      row.center as AdminSubscriptionRow["center"] | AdminSubscriptionRow["center"][],
    ),
    pricing_plan: unwrap(
      row.pricing_plan as
        | AdminSubscriptionRow["pricing_plan"]
        | AdminSubscriptionRow["pricing_plan"][],
    ),
  };
}

function normalizeReview(row: Record<string, unknown>): AdminReviewRow {
  return {
    ...(row as unknown as Omit<AdminReviewRow, "parent" | "center">),
    parent: unwrap(row.parent as AdminReviewRow["parent"] | AdminReviewRow["parent"][]),
    center: unwrap(row.center as AdminReviewRow["center"] | AdminReviewRow["center"][]),
  };
}

export async function getAdminQueueCounts(): Promise<{
  pendingProviders: number;
  pendingDocs: number;
  pendingReviews: number;
}> {
  const supabase = await createClient();
  const [provRes, docRes, revRes] = await Promise.all([
    supabase
      .from("provider_profiles")
      .select("id", { count: "exact", head: true })
      .in("verification_status", ["pending", "under_review"]),
    supabase
      .from("provider_documents")
      .select("id", { count: "exact", head: true })
      .in("verification_status", ["pending", "under_review"]),
    supabase
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("is_published", false),
  ]);

  return {
    pendingProviders: provRes.count ?? 0,
    pendingDocs: docRes.count ?? 0,
    pendingReviews: revRes.count ?? 0,
  };
}

export async function getAdminOverviewData(): Promise<QueryResult<AdminOverviewData>> {
  await io();
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [
    parentsCountRes,
    providersCountRes,
    pendingProvidersRes,
    approvedProvidersRes,
    totalCentersRes,
    publishedCentersRes,
    totalBookingsRes,
    upcomingBookingsRes,
    activeSubsRes,
    pendingDocsRes,
    unpublishedReviewsRes,
    recentProvidersRes,
    recentCentersRes,
    recentBookingsRes,
    recentReviewsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "parent"),
    supabase.from("provider_profiles").select("id", { count: "exact", head: true }),
    supabase
      .from("provider_profiles")
      .select("id", { count: "exact", head: true })
      .in("verification_status", ["pending", "under_review"]),
    supabase
      .from("provider_profiles")
      .select("id", { count: "exact", head: true })
      .eq("verification_status", "approved"),
    supabase.from("daycare_centers").select("id", { count: "exact", head: true }),
    supabase
      .from("daycare_centers")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true),
    supabase.from("bookings").select("id", { count: "exact", head: true }),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .in("status", ["requested", "accepted"])
      .gte("ends_at", nowIso),
    supabase
      .from("subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    supabase
      .from("provider_documents")
      .select("id", { count: "exact", head: true })
      .in("verification_status", ["pending", "under_review"]),
    supabase
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("is_published", false),
    supabase
      .from("provider_profiles")
      .select("id, organization_name, verification_status, created_at")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("daycare_centers")
      .select("id, name, city, is_published, created_at")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("reviews")
      .select(
        `id, booking_id, parent_id, center_id, rating, comment, is_published, created_at, updated_at,
         parent:profiles(id, full_name),
         center:daycare_centers(id, name, city, state)`,
      )
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const totalCenters = totalCentersRes.count ?? 0;
  const publishedCenters = publishedCentersRes.count ?? 0;

  return {
    data: {
      stats: {
        totalParents: parentsCountRes.count ?? 0,
        totalProviders: providersCountRes.count ?? 0,
        pendingProviderVerification: pendingProvidersRes.count ?? 0,
        approvedProviders: approvedProvidersRes.count ?? 0,
        totalCenters,
        publishedCenters,
        pendingCenterApprovals: Math.max(0, totalCenters - publishedCenters),
        totalBookings: totalBookingsRes.count ?? 0,
        upcomingBookings: upcomingBookingsRes.count ?? 0,
        activeSubscriptions: activeSubsRes.count ?? 0,
        pendingDocuments: pendingDocsRes.count ?? 0,
        unpublishedReviews: unpublishedReviewsRes.count ?? 0,
      },
      recentProviders: (recentProvidersRes.data ?? []) as AdminOverviewData["recentProviders"],
      recentCenters: (recentCentersRes.data ?? []) as AdminOverviewData["recentCenters"],
      recentBookings: (
        (recentBookingsRes.data ?? []) as unknown as Record<string, unknown>[]
      ).map(normalizeBooking),
      recentReviews: (
        (recentReviewsRes.data ?? []) as unknown as Record<string, unknown>[]
      ).map(normalizeReview),
    },
    error:
      parentsCountRes.error ?? providersCountRes.error ?? totalBookingsRes.error
        ? "Some platform statistics could not be loaded right now."
        : null,
  };
}

export async function getAdminUsersList(
  q?: string,
  sort: "newest" | "name" = "newest",
  approvalStatus?: string,
): Promise<QueryResult<AdminUserListRow[]>> {
  const supabase = await createClient();
  const [profilesRes, childrenRes, bookingsRes, subsRes, approvalColsRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, role, full_name, phone, city, avatar_url, created_at, updated_at")
        .eq("role", "parent")
        .order(sort === "name" ? "full_name" : "created_at", {
          ascending: sort === "name",
        })
        .limit(200),
      supabase.from("children").select("parent_id").limit(1000),
      supabase.from("bookings").select("parent_id").limit(2000),
      supabase.from("subscriptions").select("parent_id").limit(1000),
      supabase
        .from("profiles")
        .select("id, parent_approval_status, parent_approved_at, parent_rejection_reason")
        .eq("role", "parent")
        .limit(200),
    ]);

  if (profilesRes.error) {
    return { data: [], error: "Unable to load parent profiles right now." };
  }

  const approvalMap = new Map<
    string,
    {
      parent_approval_status?: UserProfileRecord["parent_approval_status"];
      parent_approved_at?: string | null;
      parent_rejection_reason?: string | null;
    }
  >();
  if (!approvalColsRes.error && Array.isArray(approvalColsRes.data)) {
    for (const row of approvalColsRes.data) {
      approvalMap.set(String(row.id), {
        parent_approval_status: row.parent_approval_status,
        parent_approved_at: row.parent_approved_at ?? null,
        parent_rejection_reason: row.parent_rejection_reason ?? null,
      });
    }
  }

  const cMap = new Map<string, number>();
  for (const r of childrenRes.data ?? []) cMap.set(r.parent_id, (cMap.get(r.parent_id) ?? 0) + 1);
  const bMap = new Map<string, number>();
  for (const r of bookingsRes.data ?? []) bMap.set(r.parent_id, (bMap.get(r.parent_id) ?? 0) + 1);
  const sMap = new Map<string, number>();
  for (const r of subsRes.data ?? []) sMap.set(r.parent_id, (sMap.get(r.parent_id) ?? 0) + 1);

  let rows: AdminUserListRow[] = ((profilesRes.data ?? []) as UserProfileRecord[]).map((p) => {
    const appr = approvalMap.get(p.id);
    return {
      ...p,
      parent_approval_status: appr?.parent_approval_status ?? "approved",
      parent_approved_at: appr?.parent_approved_at ?? null,
      parent_rejection_reason: appr?.parent_rejection_reason ?? null,
      children_count: cMap.get(p.id) ?? 0,
      bookings_count: bMap.get(p.id) ?? 0,
      subscriptions_count: sMap.get(p.id) ?? 0,
    };
  });

  if (approvalStatus && ["pending", "approved", "rejected", "suspended"].includes(approvalStatus)) {
    rows = rows.filter((r) => (r.parent_approval_status ?? "approved") === approvalStatus);
  }

  const search = q?.trim().toLowerCase() ?? "";
  if (search) {
    rows = rows.filter(
      (r) =>
        r.full_name.toLowerCase().includes(search) ||
        (r.city?.toLowerCase().includes(search) ?? false) ||
        r.id.toLowerCase().includes(search),
    );
  }

  return { data: rows, error: null };
}

export async function getAdminUserDetail(
  userId: string,
  currentAdminId: string,
): Promise<QueryResult<AdminUserDetailData | null>> {
  if (!isValidUuid(userId)) return { data: null, error: null };
  const supabase = await createClient();

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, full_name, phone, city, avatar_url, created_at, updated_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) return { data: null, error: "Unable to load user account." };
  if (!profile) return { data: null, error: null };

  const [childrenRes, bookingsRes, subsRes, approvalColRes, approvalLogsRes] =
    await Promise.all([
      supabase
        .from("children")
        .select("id, parent_id, first_name, age_group, created_at, updated_at")
        .eq("parent_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("bookings")
        .select(BOOKING_SELECT)
        .eq("parent_id", userId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("subscriptions")
        .select(SUBSCRIPTION_SELECT)
        .eq("parent_id", userId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("profiles")
        .select("parent_approval_status, parent_approved_at, parent_rejection_reason")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("parent_approval_logs")
        .select(
          "id, parent_id, admin_user_id, previous_status, new_status, public_reason, internal_notes, created_at",
        )
        .eq("parent_id", userId)
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

  const appr =
    !approvalColRes.error && approvalColRes.data ? approvalColRes.data : null;

  return {
    data: {
      profile: {
        ...(profile as UserProfileRecord),
        parent_approval_status: appr?.parent_approval_status ?? "approved",
        parent_approved_at: appr?.parent_approved_at ?? null,
        parent_rejection_reason: appr?.parent_rejection_reason ?? null,
      },
      isAlsoAdmin: userId === currentAdminId,
      children: (childrenRes.data ?? []) as ChildRecord[],
      bookings: ((bookingsRes.data ?? []) as unknown as Record<string, unknown>[]).map(
        normalizeBooking,
      ),
      subscriptions: ((subsRes.data ?? []) as unknown as Record<string, unknown>[]).map(
        normalizeSubscription,
      ),
      approvalLogs: !approvalLogsRes.error
        ? ((approvalLogsRes.data ?? []) as AdminUserDetailData["approvalLogs"])
        : [],
    },
    error: null,
  };
}

export async function getAdminProvidersList(filters?: {
  q?: string;
  status?: VerificationStatus | "";
}): Promise<QueryResult<AdminProviderListRow[]>> {
  const supabase = await createClient();
  const [providersRes, profilesRes, centersRes, docsRes] = await Promise.all([
    supabase
      .from("provider_profiles")
      .select(
        "id, user_id, organization_name, bio, license_number, verification_status, verified_at, rejection_reason, created_at, updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("profiles").select("id, full_name, city").eq("role", "provider").limit(500),
    supabase.from("daycare_centers").select("provider_id, is_published").limit(1000),
    supabase.from("provider_documents").select("provider_id, verification_status").limit(2000),
  ]);

  if (providersRes.error) {
    return { data: [], error: "Unable to load providers right now." };
  }

  const profileMap = new Map<string, { full_name: string; city: string | null }>();
  for (const p of profilesRes.data ?? []) {
    profileMap.set(p.id, { full_name: p.full_name, city: p.city });
  }

  const centerCounts = new Map<string, { total: number; published: number }>();
  for (const c of centersRes.data ?? []) {
    const cur = centerCounts.get(c.provider_id) ?? { total: 0, published: 0 };
    cur.total += 1;
    if (c.is_published) cur.published += 1;
    centerCounts.set(c.provider_id, cur);
  }

  const docCounts = new Map<string, { total: number; pending: number }>();
  for (const d of docsRes.data ?? []) {
    const cur = docCounts.get(d.provider_id) ?? { total: 0, pending: 0 };
    cur.total += 1;
    if (d.verification_status === "pending" || d.verification_status === "under_review") {
      cur.pending += 1;
    }
    docCounts.set(d.provider_id, cur);
  }

  let rows: AdminProviderListRow[] = (
    (providersRes.data ?? []) as ProviderProfileRecord[]
  ).map((pr) => {
    const owner = profileMap.get(pr.user_id);
    const cc = centerCounts.get(pr.id) ?? { total: 0, published: 0 };
    const dc = docCounts.get(pr.id) ?? { total: 0, pending: 0 };
    return {
      ...pr,
      owner_name: owner?.full_name?.trim() || "Provider Owner",
      owner_city: owner?.city ?? null,
      centers_count: cc.total,
      published_centers_count: cc.published,
      documents_count: dc.total,
      pending_documents_count: dc.pending,
    };
  });

  if (filters?.status) {
    rows = rows.filter((r) => r.verification_status === filters.status);
  }

  const q = filters?.q?.trim().toLowerCase() ?? "";
  if (q) {
    rows = rows.filter(
      (r) =>
        r.organization_name.toLowerCase().includes(q) ||
        r.owner_name.toLowerCase().includes(q) ||
        (r.license_number?.toLowerCase().includes(q) ?? false) ||
        (r.owner_city?.toLowerCase().includes(q) ?? false),
    );
  }

  return { data: rows, error: null };
}

export async function getAdminProviderDetail(
  providerId: string,
): Promise<QueryResult<AdminProviderDetailData | null>> {
  if (!isValidUuid(providerId)) return { data: null, error: null };
  const supabase = await createClient();

  const { data: provider, error } = await supabase
    .from("provider_profiles")
    .select(
      "id, user_id, organization_name, bio, license_number, verification_status, verified_at, rejection_reason, created_at, updated_at",
    )
    .eq("id", providerId)
    .maybeSingle();

  if (error) return { data: null, error: "Unable to load provider profile." };
  if (!provider) return { data: null, error: null };

  const baseDocCols =
    "id, provider_id, center_id, caregiver_id, document_type, storage_bucket, storage_path, original_filename, mime_type, file_size_bytes, verification_status, reviewed_by, reviewed_at, reviewer_notes, expires_at, created_at, updated_at";
  const extDocCols = `${baseDocCols}, certification_category, document_number, issuing_authority, issued_at, certification_status, malware_scan_status, metadata_stripped`;

  const [ownerRes, centersRes, docsInitialRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, role, full_name, phone, city, avatar_url, created_at, updated_at")
      .eq("id", provider.user_id)
      .maybeSingle(),
    supabase
      .from("daycare_centers")
      .select(
        "id, provider_id, name, slug, description, address_line1, address_line2, city, state, postal_code, country, is_24_7, min_age_months, max_age_months, total_capacity, is_published, contact_phone, contact_email, created_at, updated_at",
      )
      .eq("provider_id", provider.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("provider_documents")
      .select(extDocCols)
      .eq("provider_id", provider.id)
      .order("created_at", { ascending: false }),
  ]);

  let docsData = (docsInitialRes.data ?? []) as unknown as ProviderDocumentRecord[];
  if (
    docsInitialRes.error &&
    (docsInitialRes.error.code === "42703" ||
      docsInitialRes.error.message.toLowerCase().includes("column"))
  ) {
    const fallbackDocsRes = await supabase
      .from("provider_documents")
      .select(baseDocCols)
      .eq("provider_id", provider.id)
      .order("created_at", { ascending: false });
    docsData = (fallbackDocsRes.data ?? []) as unknown as ProviderDocumentRecord[];
  }

  const centers = (centersRes.data ?? []) as DaycareCenterSummary[];
  let caregivers: AdminCaregiverRow[] = [];

  if (centers.length > 0) {
    const cgRes = await supabase
      .from("caregivers")
      .select(
        `id, center_id, display_name, title, bio, years_experience, certifications, languages,
         is_background_checked, is_active, created_at, updated_at,
         center:daycare_centers(id, name, city, provider_id, provider:provider_profiles(id, organization_name))`,
      )
      .in(
        "center_id",
        centers.map((c) => c.id),
      )
      .order("created_at", { ascending: false });

    caregivers = ((cgRes.data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
      const rc = unwrap(row.center as Record<string, unknown> | Record<string, unknown>[] | null);
      return {
        ...(row as unknown as Omit<AdminCaregiverRow, "center">),
        center: rc
          ? {
              id: String(rc.id),
              name: String(rc.name),
              city: String(rc.city),
              provider_id: String(rc.provider_id),
              provider: unwrap(
                rc.provider as
                  | { id: string; organization_name: string }
                  | { id: string; organization_name: string }[],
              ),
            }
          : null,
      };
    });
  }

  return {
    data: {
      provider: provider as ProviderProfileRecord,
      ownerProfile: (ownerRes.data as UserProfileRecord | null) ?? null,
      centers,
      documents: docsData,
      caregivers,
    },
    error: null,
  };
}

export async function getAdminDocumentsList(
  status?: VerificationStatus | "",
  certStatus?: string,
): Promise<QueryResult<AdminDocumentRow[]>> {
  const supabase = await createClient();
  const baseSelect = `id, provider_id, center_id, caregiver_id, document_type, storage_bucket, storage_path,
       original_filename, mime_type, file_size_bytes, verification_status, reviewed_by,
       reviewed_at, reviewer_notes, expires_at, created_at, updated_at,
       provider:provider_profiles(id, organization_name, verification_status),
       center:daycare_centers(id, name),
       caregiver:caregivers(id, display_name)`;
  const extSelect = `id, provider_id, center_id, caregiver_id, document_type, storage_bucket, storage_path,
       original_filename, mime_type, file_size_bytes, verification_status, reviewed_by,
       reviewed_at, reviewer_notes, expires_at, created_at, updated_at,
       certification_category, document_number, issuing_authority, issued_at,
       certification_status, malware_scan_status, metadata_stripped,
       provider:provider_profiles(id, organization_name, verification_status),
       center:daycare_centers(id, name),
       caregiver:caregivers(id, display_name)`;

  const buildQuery = (selectStr: string, withCertFilter: boolean) => {
    let q = supabase
      .from("provider_documents")
      .select(selectStr)
      .order("created_at", { ascending: false })
      .limit(200);
    if (status) {
      q = q.eq("verification_status", status);
    }
    if (withCertFilter && certStatus) {
      q = q.eq("certification_status", certStatus);
    }
    return q;
  };

  let { data, error } = await buildQuery(extSelect, true);
  if (
    error &&
    (error.code === "42703" || error.message.toLowerCase().includes("column"))
  ) {
    const fallback = await buildQuery(baseSelect, false);
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    return { data: [], error: "Unable to load verification documents." };
  }

  const rows: AdminDocumentRow[] = (
    (data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as Omit<AdminDocumentRow, "provider" | "center" | "caregiver">),
    provider: unwrap(row.provider as AdminDocumentRow["provider"] | AdminDocumentRow["provider"][]),
    center: unwrap(row.center as AdminDocumentRow["center"] | AdminDocumentRow["center"][]),
    caregiver: unwrap(
      row.caregiver as AdminDocumentRow["caregiver"] | AdminDocumentRow["caregiver"][],
    ),
  }));

  return { data: rows, error: null };
}

export async function getAdminCentersList(filters?: {
  q?: string;
  published?: "published" | "draft" | "";
}): Promise<QueryResult<AdminCenterRow[]>> {
  const supabase = await createClient();
  const [centersRes, cgRes, plansRes] = await Promise.all([
    supabase
      .from("daycare_centers")
      .select(
        `id, provider_id, name, slug, description, address_line1, address_line2, city, state,
         postal_code, country, is_24_7, min_age_months, max_age_months, total_capacity,
         is_published, contact_phone, contact_email, created_at, updated_at,
         provider:provider_profiles(id, organization_name, verification_status)`,
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("caregivers").select("center_id").limit(1000),
    supabase.from("pricing_plans").select("center_id").limit(1000),
  ]);

  if (centersRes.error) {
    return { data: [], error: "Unable to load daycare centres." };
  }

  const cgMap = new Map<string, number>();
  for (const r of cgRes.data ?? []) cgMap.set(r.center_id, (cgMap.get(r.center_id) ?? 0) + 1);
  const plMap = new Map<string, number>();
  for (const r of plansRes.data ?? []) plMap.set(r.center_id, (plMap.get(r.center_id) ?? 0) + 1);

  let rows: AdminCenterRow[] = (
    (centersRes.data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as Omit<AdminCenterRow, "provider" | "caregivers_count" | "plans_count">),
    provider: unwrap(row.provider as AdminCenterRow["provider"] | AdminCenterRow["provider"][]),
    caregivers_count: cgMap.get(String(row.id)) ?? 0,
    plans_count: plMap.get(String(row.id)) ?? 0,
  }));

  if (filters?.published === "published") rows = rows.filter((r) => r.is_published);
  if (filters?.published === "draft") rows = rows.filter((r) => !r.is_published);

  const q = filters?.q?.trim().toLowerCase() ?? "";
  if (q) {
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        (r.provider?.organization_name.toLowerCase().includes(q) ?? false),
    );
  }

  return { data: rows, error: null };
}

export async function getAdminCenterDetail(
  centerId: string,
): Promise<QueryResult<AdminCenterRow | null>> {
  if (!isValidUuid(centerId)) return { data: null, error: null };
  const supabase = await createClient();
  const [centerRes, cgRes, plRes, modRes] = await Promise.all([
    supabase
      .from("daycare_centers")
      .select(
        `id, provider_id, name, slug, description, address_line1, address_line2, city, state,
         postal_code, country, is_24_7, min_age_months, max_age_months, total_capacity,
         is_published, contact_phone, contact_email, created_at, updated_at,
         provider:provider_profiles(id, organization_name, verification_status)`,
      )
      .eq("id", centerId)
      .maybeSingle(),
    supabase
      .from("caregivers")
      .select("id", { count: "exact", head: true })
      .eq("center_id", centerId),
    supabase
      .from("pricing_plans")
      .select("id", { count: "exact", head: true })
      .eq("center_id", centerId),
    supabase
      .from("daycare_centers")
      .select(
        "approved_description, description_moderation_status, description_rejection_reason",
      )
      .eq("id", centerId)
      .maybeSingle(),
  ]);

  if (centerRes.error) return { data: null, error: "Unable to load daycare centre." };
  if (!centerRes.data) return { data: null, error: null };

  const row = centerRes.data as unknown as Record<string, unknown>;
  const modData = !modRes.error && modRes.data ? modRes.data : null;
  return {
    data: {
      ...(row as unknown as Omit<AdminCenterRow, "provider" | "caregivers_count" | "plans_count">),
      ...(modData
        ? {
            approved_description:
              typeof modData.approved_description === "string"
                ? modData.approved_description
                : null,
            description_moderation_status: modData.description_moderation_status,
            description_rejection_reason:
              typeof modData.description_rejection_reason === "string"
                ? modData.description_rejection_reason
                : null,
          }
        : {}),
      provider: unwrap(row.provider as AdminCenterRow["provider"] | AdminCenterRow["provider"][]),
      caregivers_count: cgRes.count ?? 0,
      plans_count: plRes.count ?? 0,
    },
    error: null,
  };
}

export async function getAdminCaregiversList(
  bgFilter?: "checked" | "unchecked" | "",
): Promise<QueryResult<AdminCaregiverRow[]>> {
  const supabase = await createClient();
  let query = supabase
    .from("caregivers")
    .select(
      `id, center_id, display_name, title, bio, years_experience, certifications, languages,
       is_background_checked, is_active, created_at, updated_at,
       center:daycare_centers(id, name, city, provider_id, provider:provider_profiles(id, organization_name))`,
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (bgFilter === "checked") query = query.eq("is_background_checked", true);
  if (bgFilter === "unchecked") query = query.eq("is_background_checked", false);

  const [cgRes, modRes] = await Promise.all([
    query,
    supabase
      .from("caregivers")
      .select(
        "id, approved_bio, bio_moderation_status, bio_rejection_reason, bg_verified_by, bg_verified_at",
      )
      .limit(200),
  ]);
  const { data, error } = cgRes;
  if (error) return { data: [], error: "Unable to load caregivers." };

  const modMap = new Map<string, Record<string, unknown>>();
  if (!modRes.error && Array.isArray(modRes.data)) {
    for (const m of modRes.data as Array<Record<string, unknown>>) {
      modMap.set(String(m.id), m);
    }
  }

  const rows: AdminCaregiverRow[] = (
    (data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => {
    const rc = unwrap(row.center as Record<string, unknown> | Record<string, unknown>[] | null);
    const mod = modMap.get(String(row.id));
    return {
      ...(row as unknown as Omit<AdminCaregiverRow, "center">),
      ...(mod
        ? {
            approved_bio:
              typeof mod.approved_bio === "string" ? mod.approved_bio : null,
            bio_moderation_status: mod.bio_moderation_status as AdminCaregiverRow["bio_moderation_status"],
            bio_rejection_reason:
              typeof mod.bio_rejection_reason === "string"
                ? mod.bio_rejection_reason
                : null,
            bg_verified_by:
              typeof mod.bg_verified_by === "string" ? mod.bg_verified_by : null,
            bg_verified_at:
              typeof mod.bg_verified_at === "string" ? mod.bg_verified_at : null,
          }
        : {}),
      center: rc
        ? {
            id: String(rc.id),
            name: String(rc.name),
            city: String(rc.city),
            provider_id: String(rc.provider_id),
            provider: unwrap(
              rc.provider as
                | { id: string; organization_name: string }
                | { id: string; organization_name: string }[],
            ),
          }
        : null,
    };
  });

  return { data: rows, error: null };
}

export async function getAdminBookingsList(filters?: {
  status?: BookingStatus | "";
  q?: string;
}): Promise<QueryResult<AdminBookingRow[]>> {
  const supabase = await createClient();
  let query = supabase
    .from("bookings")
    .select(BOOKING_SELECT)
    .order("created_at", { ascending: false })
    .limit(200);

  if (filters?.status) query = query.eq("status", filters.status);

  const { data, error } = await query;
  if (error) return { data: [], error: "Unable to load bookings." };

  let rows = ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeBooking);
  const q = filters?.q?.trim().toLowerCase() ?? "";
  if (q) {
    rows = rows.filter(
      (b) =>
        (b.parent?.full_name.toLowerCase().includes(q) ?? false) ||
        (b.child?.first_name.toLowerCase().includes(q) ?? false) ||
        (b.center?.name.toLowerCase().includes(q) ?? false) ||
        b.id.toLowerCase().includes(q),
    );
  }
  return { data: rows, error: null };
}

export interface AdminBookingsPageData {
  bookings: AdminBookingRow[];
  counts: {
    total: number;
    requested: number;
    accepted: number;
    completed: number;
    rejected: number;
    cancelled: number;
  };
  centers: Array<{ id: string; name: string; city: string }>;
  providers: Array<{ id: string; organization_name: string }>;
}

export async function getAdminBookingsPageData(filters?: {
  status?: BookingStatus | "";
  q?: string;
  centerId?: string;
  providerId?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<QueryResult<AdminBookingsPageData>> {
  const supabase = await createClient();

  let bookingsQuery = supabase
    .from("bookings")
    .select(BOOKING_SELECT)
    .order("created_at", { ascending: false })
    .limit(300);

  if (filters?.status) bookingsQuery = bookingsQuery.eq("status", filters.status);
  if (filters?.centerId && isValidUuid(filters.centerId)) {
    bookingsQuery = bookingsQuery.eq("center_id", filters.centerId);
  }
  if (filters?.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom)) {
    bookingsQuery = bookingsQuery.gte("starts_at", `${filters.dateFrom}T00:00:00.000Z`);
  }
  if (filters?.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
    bookingsQuery = bookingsQuery.lte("starts_at", `${filters.dateTo}T23:59:59.999Z`);
  }

  const [bookingsRes, statusRowsRes, centersRes, providersRes] = await Promise.all([
    bookingsQuery,
    supabase.from("bookings").select("status").limit(5000),
    supabase.from("daycare_centers").select("id, name, city").order("name", { ascending: true }),
    supabase
      .from("provider_profiles")
      .select("id, organization_name")
      .order("organization_name", { ascending: true }),
  ]);

  const counts = {
    total: 0,
    requested: 0,
    accepted: 0,
    completed: 0,
    rejected: 0,
    cancelled: 0,
  };
  for (const r of statusRowsRes.data ?? []) {
    counts.total += 1;
    if (r.status === "requested") counts.requested += 1;
    else if (r.status === "accepted") counts.accepted += 1;
    else if (r.status === "completed") counts.completed += 1;
    else if (r.status === "rejected") counts.rejected += 1;
    else if (r.status === "cancelled") counts.cancelled += 1;
  }

  if (bookingsRes.error) {
    return {
      data: { bookings: [], counts, centers: [], providers: [] },
      error: "Unable to load bookings.",
    };
  }

  let bookings = ((bookingsRes.data ?? []) as unknown as Record<string, unknown>[]).map(
    normalizeBooking,
  );

  if (filters?.providerId && isValidUuid(filters.providerId)) {
    bookings = bookings.filter((b) => b.center?.provider?.id === filters.providerId);
  }

  const q = filters?.q?.trim().toLowerCase() ?? "";
  if (q) {
    bookings = bookings.filter(
      (b) =>
        (b.parent?.full_name.toLowerCase().includes(q) ?? false) ||
        (b.child?.first_name.toLowerCase().includes(q) ?? false) ||
        (b.center?.name.toLowerCase().includes(q) ?? false) ||
        (b.center?.provider?.organization_name.toLowerCase().includes(q) ?? false) ||
        b.id.toLowerCase().includes(q),
    );
  }

  return {
    data: {
      bookings,
      counts,
      centers: (centersRes.data ?? []) as Array<{ id: string; name: string; city: string }>,
      providers: (providersRes.data ?? []) as Array<{ id: string; organization_name: string }>,
    },
    error: null,
  };
}
export async function getAdminBookingDetail(
  bookingId: string,
): Promise<QueryResult<AdminBookingRow | null>> {
  if (!isValidUuid(bookingId)) return { data: null, error: null };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(BOOKING_SELECT)
    .eq("id", bookingId)
    .maybeSingle();

  if (error) return { data: null, error: "Unable to load booking." };
  if (!data) return { data: null, error: null };
  return {
    data: normalizeBooking(data as unknown as Record<string, unknown>),
    error: null,
  };
}

export async function getAdminBookingModerationNotes(
  bookingId: string,
): Promise<AdminBookingModerationNoteRow[]> {
  if (!isValidUuid(bookingId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("booking_moderation_notes")
    .select("id, booking_id, admin_user_id, action_status, note, created_at")
    .eq("booking_id", bookingId)
    .order("created_at", { ascending: false })
    .limit(50);

  // Gracefully return empty list if the proposed migration has not been applied yet.
  if (error || !data) return [];
  return data as AdminBookingModerationNoteRow[];
}

export async function getAdminSubscriptionsList(
  status?: SubscriptionStatus | "",
): Promise<QueryResult<AdminSubscriptionRow[]>> {
  const supabase = await createClient();
  let query = supabase
    .from("subscriptions")
    .select(SUBSCRIPTION_SELECT)
    .order("created_at", { ascending: false })
    .limit(200);

  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  if (error) return { data: [], error: "Unable to load subscriptions." };

  return {
    data: ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeSubscription),
    error: null,
  };
}

export async function getAdminPricingData(): Promise<
  QueryResult<{
    plans: AdminPricingPlanRow[];
    centers: Array<{ id: string; name: string; city: string }>;
  }>
> {
  const supabase = await createClient();
  const [plansRes, centersRes, bRefsRes, sRefsRes] = await Promise.all([
    supabase
      .from("pricing_plans")
      .select(
        `id, center_id, name, billing_unit, price_cents, currency, age_group,
         included_hours_per_month, is_active,
         center:daycare_centers(id, name, city, state)`,
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("daycare_centers").select("id, name, city").order("name", { ascending: true }),
    supabase.from("bookings").select("pricing_plan_id").limit(2000),
    supabase.from("subscriptions").select("pricing_plan_id").limit(1000),
  ]);

  if (plansRes.error) {
    return { data: { plans: [], centers: [] }, error: "Unable to load pricing plans." };
  }

  const bMap = new Map<string, number>();
  for (const r of bRefsRes.data ?? []) bMap.set(r.pricing_plan_id, (bMap.get(r.pricing_plan_id) ?? 0) + 1);
  const sMap = new Map<string, number>();
  for (const r of sRefsRes.data ?? []) sMap.set(r.pricing_plan_id, (sMap.get(r.pricing_plan_id) ?? 0) + 1);

  const plans: AdminPricingPlanRow[] = (
    (plansRes.data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as PricingPlanRecord),
    center: unwrap(
      row.center as AdminPricingPlanRow["center"] | AdminPricingPlanRow["center"][],
    ),
    booking_ref_count: bMap.get(String(row.id)) ?? 0,
    subscription_ref_count: sMap.get(String(row.id)) ?? 0,
  }));

  return {
    data: {
      plans,
      centers: (centersRes.data ?? []) as Array<{ id: string; name: string; city: string }>,
    },
    error: null,
  };
}

export async function getAdminReviewsList(
  publishedFilter?: "published" | "moderated" | "",
): Promise<QueryResult<AdminReviewRow[]>> {
  const supabase = await createClient();
  let query = supabase
    .from("reviews")
    .select(
      `id, booking_id, parent_id, center_id, rating, comment, is_published, created_at, updated_at,
       parent:profiles(id, full_name),
       center:daycare_centers(id, name, city, state)`,
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (publishedFilter === "published") query = query.eq("is_published", true);
  if (publishedFilter === "moderated") query = query.eq("is_published", false);

  const [revRes, modRes] = await Promise.all([
    query,
    supabase
      .from("reviews")
      .select("id, moderation_status, moderation_notes, moderated_at")
      .limit(200),
  ]);
  const { data, error } = revRes;
  if (error) return { data: [], error: "Unable to load reviews." };

  const modMap = new Map<string, Record<string, unknown>>();
  if (!modRes.error && Array.isArray(modRes.data)) {
    for (const m of modRes.data as Array<Record<string, unknown>>) {
      modMap.set(String(m.id), m);
    }
  }

  return {
    data: ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
      const base = normalizeReview(row);
      const mod = modMap.get(base.id);
      return mod
        ? {
            ...base,
            moderation_status: mod.moderation_status as AdminReviewRow["moderation_status"],
            moderation_notes:
              typeof mod.moderation_notes === "string" ? mod.moderation_notes : null,
            moderated_at:
              typeof mod.moderated_at === "string" ? mod.moderated_at : null,
          }
        : base;
    }),
    error: null,
  };
}

export async function getAdminNotificationsData(): Promise<
  QueryResult<{
    notifications: AdminNotificationRow[];
    users: AdminNotificationTargetUser[];
  }>
> {
  const supabase = await createClient();
  const [notifsRes, usersRes] = await Promise.all([
    supabase
      .from("notifications")
      .select(
        `id, user_id, type, title, body, related_booking_id, related_center_id, is_read,
         read_at, created_at, updated_at,
         recipient:profiles(id, full_name, role)`,
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("profiles")
      .select("id, full_name, role")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (notifsRes.error) {
    return { data: { notifications: [], users: [] }, error: "Unable to load notifications." };
  }

  const notifications: AdminNotificationRow[] = (
    (notifsRes.data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    ...(row as unknown as Omit<AdminNotificationRow, "recipient">),
    recipient: unwrap(
      row.recipient as AdminNotificationRow["recipient"] | AdminNotificationRow["recipient"][],
    ),
  }));

  return {
    data: {
      notifications,
      users: (usersRes.data ?? []) as AdminNotificationTargetUser[],
    },
    error: null,
  };
}

function bucketByMonth(dates: string[]): Array<{ label: string; count: number }> {
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit" });
  const now = new Date();
  const buckets = new Map<string, number>();

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.set(fmt.format(d), 0);
  }

  for (const iso of dates) {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) continue;
    const key = fmt.format(dt);
    if (buckets.has(key)) {
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
  }

  return Array.from(buckets.entries()).map(([label, count]) => ({ label, count }));
}

export async function getAdminReportsData(): Promise<QueryResult<AdminReportsData>> {
  await io();
  const supabase = await createClient();

  const [parentsRes, providersRes, centersRes, bookingsRes, subsRes, reviewsRes, docsRes] =
    await Promise.all([
      supabase.from("profiles").select("created_at").eq("role", "parent").limit(2000),
      supabase
        .from("provider_profiles")
        .select("verification_status, created_at")
        .limit(2000),
      supabase.from("daycare_centers").select("is_published").limit(2000),
      supabase.from("bookings").select("status, created_at").limit(3000),
      supabase.from("subscriptions").select("status").limit(2000),
      supabase.from("reviews").select("rating").limit(2000),
      supabase
        .from("provider_documents")
        .select("verification_status, document_type")
        .limit(2000),
    ]);

  const vStatuses: VerificationStatus[] = [
    "pending",
    "under_review",
    "approved",
    "rejected",
    "suspended",
  ];
  const bStatuses: BookingStatus[] = [
    "requested",
    "accepted",
    "completed",
    "rejected",
    "cancelled",
  ];
  const sStatuses: SubscriptionStatus[] = [
    "pending",
    "active",
    "paused",
    "cancelled",
    "expired",
  ];
  const dTypes: DocumentType[] = [
    "childcare_license",
    "government_id",
    "background_check",
    "first_aid_certification",
    "safety_inspection",
    "insurance_certificate",
    "other",
  ];

  const vMap = new Map<VerificationStatus, number>();
  for (const r of providersRes.data ?? []) {
    vMap.set(r.verification_status, (vMap.get(r.verification_status) ?? 0) + 1);
  }

  const bMap = new Map<BookingStatus, number>();
  for (const r of bookingsRes.data ?? []) {
    bMap.set(r.status, (bMap.get(r.status) ?? 0) + 1);
  }

  const sMap = new Map<SubscriptionStatus, number>();
  for (const r of subsRes.data ?? []) {
    sMap.set(r.status, (sMap.get(r.status) ?? 0) + 1);
  }

  const rMap = new Map<number, number>();
  for (const r of reviewsRes.data ?? []) {
    rMap.set(r.rating, (rMap.get(r.rating) ?? 0) + 1);
  }

  const docSMap = new Map<VerificationStatus, number>();
  const docTMap = new Map<DocumentType, number>();
  for (const r of docsRes.data ?? []) {
    docSMap.set(r.verification_status, (docSMap.get(r.verification_status) ?? 0) + 1);
    docTMap.set(r.document_type, (docTMap.get(r.document_type) ?? 0) + 1);
  }

  const published = (centersRes.data ?? []).filter((c) => c.is_published).length;
  const draft = Math.max(0, (centersRes.data ?? []).length - published);

  return {
    data: {
      parentRegistrationsByMonth: bucketByMonth(
        (parentsRes.data ?? []).map((p) => p.created_at),
      ),
      providerRegistrationsByMonth: bucketByMonth(
        (providersRes.data ?? []).map((p) => p.created_at),
      ),
      bookingsByMonth: bucketByMonth((bookingsRes.data ?? []).map((b) => b.created_at)),
      verificationBreakdown: vStatuses.map((status) => ({
        status,
        count: vMap.get(status) ?? 0,
      })),
      centerPublication: { published, draft },
      bookingStatusBreakdown: bStatuses.map((status) => ({
        status,
        count: bMap.get(status) ?? 0,
      })),
      subscriptionStatusBreakdown: sStatuses.map((status) => ({
        status,
        count: sMap.get(status) ?? 0,
      })),
      ratingDistribution: [5, 4, 3, 2, 1].map((rating) => ({
        rating,
        count: rMap.get(rating) ?? 0,
      })),
      documentStatusBreakdown: vStatuses.map((status) => ({
        status,
        count: docSMap.get(status) ?? 0,
      })),
      documentTypeBreakdown: dTypes.map((type) => ({
        type,
        count: docTMap.get(type) ?? 0,
      })),
    },
    error:
      parentsRes.error ?? providersRes.error ?? bookingsRes.error
        ? "Some report metrics could not be loaded right now."
        : null,
  };
}

const ADMIN_PAYMENT_SELECT = `
  id, user_id, center_id, booking_id, subscription_id, amount_cents, currency,
  payment_provider, payment_mode, payment_method, payment_status,
  transaction_reference, failure_reason, paid_at, created_at, updated_at,
  user:profiles(id, full_name),
  center:daycare_centers(id, name, city, state),
  booking:bookings(
    id, status, booking_type, starts_at, ends_at,
    child:children(first_name)
  ),
  subscription:subscriptions(
    id, status, current_period_start, current_period_end,
    child:children(first_name),
    pricing_plan:pricing_plans(name)
  )
`;

function normalizeAdminPaymentRow(row: Record<string, unknown>): AdminPaymentRow {
  const rawBooking = unwrap(row.booking as Record<string, unknown> | Record<string, unknown>[] | null);
  const rawSub = unwrap(row.subscription as Record<string, unknown> | Record<string, unknown>[] | null);

  return {
    ...(row as unknown as Omit<
      AdminPaymentRow,
      "user" | "center" | "booking" | "subscription"
    >),
    user: unwrap(row.user as AdminPaymentRow["user"] | AdminPaymentRow["user"][]),
    center: unwrap(row.center as AdminPaymentRow["center"] | AdminPaymentRow["center"][]),
    booking: rawBooking
      ? {
          id: String(rawBooking.id),
          status: rawBooking.status as BookingStatus,
          booking_type: rawBooking.booking_type as AdminPaymentRow["booking"] extends infer B
            ? B extends { booking_type: infer T }
              ? T
              : never
            : never,
          starts_at: String(rawBooking.starts_at),
          ends_at: String(rawBooking.ends_at),
          child: unwrap(
            rawBooking.child as
              | NonNullable<AdminPaymentRow["booking"]>["child"]
              | NonNullable<AdminPaymentRow["booking"]>["child"][],
          ),
        }
      : null,
    subscription: rawSub
      ? {
          id: String(rawSub.id),
          status: rawSub.status as SubscriptionStatus,
          current_period_start: String(rawSub.current_period_start),
          current_period_end: String(rawSub.current_period_end),
          child: unwrap(
            rawSub.child as
              | NonNullable<AdminPaymentRow["subscription"]>["child"]
              | NonNullable<AdminPaymentRow["subscription"]>["child"][],
          ),
          pricing_plan: unwrap(
            rawSub.pricing_plan as
              | NonNullable<AdminPaymentRow["subscription"]>["pricing_plan"]
              | NonNullable<AdminPaymentRow["subscription"]>["pricing_plan"][],
          ),
        }
      : null,
  };
}

export async function getAdminPaymentsPageData(filters?: {
  status?: AdminPaymentFilterStatus;
  kind?: "all" | "booking" | "subscription";
  q?: string;
}): Promise<QueryResult<AdminPaymentsPageData>> {
  await io();
  const supabase = await createClient();

  const [listRes, summaryRes] = await Promise.all([
    supabase
      .from("payments")
      .select(ADMIN_PAYMENT_SELECT)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("payments")
      .select("payment_status, amount_cents, currency, booking_id, subscription_id")
      .limit(5000),
  ]);

  const emptyCounts: AdminPaymentsPageData["counts"] = {
    total: 0,
    successful: 0,
    failed: 0,
    cancelled: 0,
    bookingCount: 0,
    subscriptionCount: 0,
    simulatedTotalsByCurrency: [],
  };

  if (listRes.error || summaryRes.error) {
    const errMsg = (listRes.error?.message ?? summaryRes.error?.message ?? "").toLowerCase();
    const missingTable =
      errMsg.includes("does not exist") ||
      errMsg.includes("schema cache") ||
      errMsg.includes("could not find the table");

    if (missingTable) {
      return {
        data: { payments: [], schemaPending: true, counts: emptyCounts },
        error: null,
      };
    }

    return {
      data: { payments: [], schemaPending: false, counts: emptyCounts },
      error: "Unable to load demo payments right now.",
    };
  }

  const currencyMap = new Map<string, number>();
  for (const row of summaryRes.data ?? []) {
    emptyCounts.total += 1;
    if (row.payment_status === "successful") {
      emptyCounts.successful += 1;
      const cur = String(row.currency || "USD");
      currencyMap.set(cur, (currencyMap.get(cur) ?? 0) + Number(row.amount_cents || 0));
    } else if (row.payment_status === "failed") {
      emptyCounts.failed += 1;
    } else if (row.payment_status === "cancelled") {
      emptyCounts.cancelled += 1;
    }
    if (row.booking_id) emptyCounts.bookingCount += 1;
    if (row.subscription_id) emptyCounts.subscriptionCount += 1;
  }

  emptyCounts.simulatedTotalsByCurrency = Array.from(currencyMap.entries()).map(
    ([currency, totalCents]) => ({ currency, totalCents }),
  );

  let payments = ((listRes.data ?? []) as unknown as Record<string, unknown>[]).map(
    normalizeAdminPaymentRow,
  );

  if (filters?.status) {
    payments = payments.filter((p) => p.payment_status === filters.status);
  }
  if (filters?.kind === "booking") {
    payments = payments.filter((p) => Boolean(p.booking_id));
  } else if (filters?.kind === "subscription") {
    payments = payments.filter((p) => Boolean(p.subscription_id));
  }

  const q = filters?.q?.trim().toLowerCase() ?? "";
  if (q) {
    payments = payments.filter(
      (p) =>
        p.transaction_reference.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.booking_id?.toLowerCase().includes(q) ?? false) ||
        (p.subscription_id?.toLowerCase().includes(q) ?? false) ||
        (p.user?.full_name.toLowerCase().includes(q) ?? false) ||
        (p.center?.name.toLowerCase().includes(q) ?? false) ||
        (p.booking?.child?.first_name.toLowerCase().includes(q) ?? false) ||
        (p.subscription?.child?.first_name.toLowerCase().includes(q) ?? false),
    );
  }

  return {
    data: {
      payments,
      schemaPending: false,
      counts: emptyCounts,
    },
    error: null,
  };
}

export async function getAdminPaymentsForBooking(
  bookingId: string,
): Promise<AdminPaymentRow[]> {
  if (!isValidUuid(bookingId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(ADMIN_PAYMENT_SELECT)
    .eq("booking_id", bookingId)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error || !data) return [];
  return (data as unknown as Record<string, unknown>[]).map(normalizeAdminPaymentRow);
}

export async function getAdminPaymentDetail(
  paymentId: string,
): Promise<QueryResult<AdminPaymentRow | null>> {
  await io();
  if (!isValidUuid(paymentId)) return { data: null, error: null };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(ADMIN_PAYMENT_SELECT)
    .eq("id", paymentId)
    .maybeSingle();

  if (error) {
    return { data: null, error: "Unable to load demo payment details." };
  }
  if (!data) return { data: null, error: null };

  return {
    data: normalizeAdminPaymentRow(data as unknown as Record<string, unknown>),
    error: null,
  };
}

export async function getAdminKpiAnalyticsData(options?: {
  startDate?: string | null;
  endDate?: string | null;
  city?: string | null;
}): Promise<{
  analytics: AdminKpiAnalytics;
  availableCities: string[];
  usingFallback: boolean;
}> {
  await io();
  const supabase = await createClient();
  const { startDate, endDate } = normalizeDateWindow(
    options?.startDate,
    options?.endDate,
  );
  const cityFilter = options?.city?.trim() ? options.city.trim().toLowerCase() : null;

  const [rpcRes, citiesRes] = await Promise.all([
    supabase.rpc("get_admin_kpi_analytics", {
      p_start_date: startDate,
      p_end_date: endDate,
      p_city: cityFilter,
    }),
    supabase.from("daycare_centers").select("city").limit(500),
  ]);

  const availableCities = Array.from(
    new Set(
      ((citiesRes.data ?? []) as Array<{ city: string | null }>)
        .map((c) => c.city?.trim() ?? "")
        .filter(Boolean),
    ),
  ).sort((a, b) => a.localeCompare(b));

  if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
    return {
      analytics: rpcRes.data as AdminKpiAnalytics,
      availableCities,
      usingFallback: false,
    };
  }

  // Safe pre-migration fallback computed from live base tables (zero PII)
  const startIso = `${startDate}T00:00:00.000Z`;
  const endDt = new Date(`${endDate}T00:00:00.000Z`);
  endDt.setUTCDate(endDt.getUTCDate() + 1);
  const endIso = endDt.toISOString();

  const [profilesRes, providersRes, centersRes, bookingsRes, subsRes, slotsRes, reviewsRes, cgRes, paymentsRes] =
    await Promise.all([
      supabase.from("profiles").select("role, created_at").limit(3000),
      supabase.from("provider_profiles").select("verification_status, created_at").limit(2000),
      supabase.from("daycare_centers").select("id, city, is_published").limit(2000),
      supabase.from("bookings").select("center_id, status, created_at").limit(3000),
      supabase.from("subscriptions").select("center_id, parent_id, status").limit(2000),
      supabase.from("availability_slots").select("center_id, capacity, booked_count, starts_at, is_active").limit(3000),
      supabase.from("reviews").select("center_id, rating, is_published").limit(2000),
      supabase.from("caregivers").select("is_background_checked, is_active").limit(2000),
      supabase.from("payments").select("payment_status, created_at").limit(3000),
    ]);

  const centersAll = (centersRes.data ?? []) as Array<{ id: string; city: string; is_published: boolean }>;
  const centerCityMap = new Map<string, string>();
  const filteredCenterIds = new Set<string>();
  const cityCounts = new Map<string, { total: number; published: number }>();

  for (const c of centersAll) {
    const cityName = c.city?.trim() || "Unknown";
    centerCityMap.set(c.id, cityName.toLowerCase());
    if (!cityFilter || cityName.toLowerCase() === cityFilter) {
      filteredCenterIds.add(c.id);
      const cur = cityCounts.get(cityName) ?? { total: 0, published: 0 };
      cur.total += 1;
      if (c.is_published) cur.published += 1;
      cityCounts.set(cityName, cur);
    }
  }

  const profiles = (profilesRes.data ?? []) as Array<{ role: string; created_at: string }>;
  const parentProfiles = profiles.filter((p) => p.role === "parent");
  const providerProfiles = profiles.filter((p) => p.role === "provider");

  const providers = (providersRes.data ?? []) as Array<{ verification_status: string; created_at: string }>;
  const bookingsInWindow = ((bookingsRes.data ?? []) as Array<{ center_id: string; status: string; created_at: string }>)
    .filter(
      (b) =>
        b.created_at >= startIso &&
        b.created_at < endIso &&
        (!cityFilter || filteredCenterIds.has(b.center_id)),
    );

  const requested = bookingsInWindow.filter((b) => b.status === "requested").length;
  const accepted = bookingsInWindow.filter((b) => b.status === "accepted").length;
  const completed = bookingsInWindow.filter((b) => b.status === "completed").length;
  const rejected = bookingsInWindow.filter((b) => b.status === "rejected").length;
  const cancelled = bookingsInWindow.filter((b) => b.status === "cancelled").length;

  const subsActive = ((subsRes.data ?? []) as Array<{ center_id: string; parent_id: string; status: string }>)
    .filter((s) => s.status === "active" && (!cityFilter || filteredCenterIds.has(s.center_id)));
  const activeSubParents = new Set(subsActive.map((s) => s.parent_id)).size;

  const activeSlots = ((slotsRes.data ?? []) as Array<{ center_id: string; capacity: number; booked_count: number; starts_at: string; is_active: boolean }>)
    .filter(
      (sl) =>
        sl.is_active &&
        sl.starts_at >= startIso &&
        sl.starts_at < endIso &&
        (!cityFilter || filteredCenterIds.has(sl.center_id)),
    );
  const totalCapacity = activeSlots.reduce((s, x) => s + Number(x.capacity || 0), 0);
  const totalBooked = activeSlots.reduce((s, x) => s + Number(x.booked_count || 0), 0);

  const publishedReviews = ((reviewsRes.data ?? []) as Array<{ center_id: string; rating: number; is_published: boolean }>)
    .filter((r) => r.is_published && (!cityFilter || filteredCenterIds.has(r.center_id)));
  const avgRating =
    publishedReviews.length > 0
      ? Math.round(
          (publishedReviews.reduce((sum, r) => sum + r.rating, 0) / publishedReviews.length) * 100,
        ) / 100
      : 0;

  const paymentsWindow = !paymentsRes.error
    ? ((paymentsRes.data ?? []) as Array<{ payment_status: string; created_at: string }>).filter(
        (p) => p.created_at >= startIso && p.created_at < endIso,
      )
    : [];

  return {
    analytics: {
      window: { startDate, endDate, cityFilter },
      users: {
        totalParents: parentProfiles.length,
        totalProviders: providerProfiles.length,
        totalRegistered: profiles.length,
        approvedParents: parentProfiles.length,
        pendingParents: 0,
        periodNewParents: parentProfiles.filter((p) => p.created_at >= startIso && p.created_at < endIso).length,
        periodNewProviders: providerProfiles.filter((p) => p.created_at >= startIso && p.created_at < endIso).length,
      },
      providers: {
        verified: providers.filter((p) => p.verification_status === "approved").length,
        pending: providers.filter((p) => p.verification_status === "pending" || p.verification_status === "under_review").length,
        rejected: providers.filter((p) => p.verification_status === "rejected" || p.verification_status === "suspended").length,
        periodApplications: providers.filter((p) => p.created_at >= startIso && p.created_at < endIso).length,
      },
      centers: {
        published: Array.from(cityCounts.values()).reduce((s, x) => s + x.published, 0),
        pending: Array.from(cityCounts.values()).reduce((s, x) => s + (x.total - x.published), 0),
        total: Array.from(cityCounts.values()).reduce((s, x) => s + x.total, 0),
        cityDistribution: Array.from(cityCounts.entries())
          .map(([city, counts]) => ({ city, total: counts.total, published: counts.published }))
          .sort((a, b) => b.total - a.total)
          .slice(0, 25),
      },
      bookings: {
        totalInPeriod: bookingsInWindow.length,
        requested,
        accepted,
        completed,
        rejected,
        cancelled,
        conversionRatePercent: computeConversionRatePercent(accepted + completed, bookingsInWindow.length),
      },
      subscriptions: {
        activeSubscriptions: subsActive.length,
        adoptionRatePercent: computeSubscriptionAdoptionPercent(activeSubParents, parentProfiles.length),
      },
      utilization: {
        totalCapacity,
        totalBooked,
        averageUtilizationPercent: computeUtilizationPercent(totalBooked, totalCapacity),
      },
      satisfaction: {
        publishedReviews: publishedReviews.length,
        averageRating: avgRating,
      },
      operations: {
        pendingDisputes: 0,
        resolvedDisputes: 0,
        expiringCertifications30d: 0,
        pendingCaregiverVerifications: ((cgRes.data ?? []) as Array<{ is_background_checked: boolean; is_active: boolean }>).filter(
          (cg) => cg.is_active && !cg.is_background_checked,
        ).length,
      },
      demoPayments: {
        isDemoOnly: true,
        totalTransactions: paymentsWindow.length,
        successfulCount: paymentsWindow.filter((p) => p.payment_status === "successful").length,
        failedCount: paymentsWindow.filter((p) => p.payment_status === "failed").length,
        cancelledCount: paymentsWindow.filter((p) => p.payment_status === "cancelled").length,
      },
    },
    availableCities,
    usingFallback: true,
  };
}
