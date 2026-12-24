import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/parent/validation";
import type {
  DisputeAuditLogRecord,
  DisputeMessageRecord,
  DisputeRecord,
} from "@/lib/disputes/validation";
import type { QueryResult } from "@/types/parent";

function isMissingDisputeSchema(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

export interface DisputeListWithBookings {
  schemaReady: boolean;
  disputes: DisputeRecord[];
  eligibleBookings?: Array<{ id: string; centerName: string; startsAt: string; status: string }>;
}

export async function getParentDisputesPageData(
  parentId: string,
): Promise<QueryResult<DisputeListWithBookings>> {
  const supabase = await createClient();
  const [disputesRes, bookingsRes] = await Promise.all([
    supabase
      .from("disputes")
      .select(
        "id, booking_id, parent_id, center_id, category, priority, status, subject, description, resolution_summary, resolved_by, resolved_at, created_at, updated_at",
      )
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("bookings")
      .select("id, center_id, starts_at, status")
      .eq("parent_id", parentId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (isMissingDisputeSchema(disputesRes.error)) {
    return { data: { schemaReady: false, disputes: [], eligibleBookings: [] }, error: null };
  }
  if (disputesRes.error) {
    return {
      data: { schemaReady: true, disputes: [], eligibleBookings: [] },
      error: "Unable to load booking disputes right now.",
    };
  }

  const bookingRows = bookingsRes.data ?? [];
  const centerIds = Array.from(
    new Set([
      ...bookingRows.map((b) => String(b.center_id)),
      ...(disputesRes.data ?? []).map((d) => String(d.center_id)),
    ]),
  );

  const centerNameMap = new Map<string, string>();
  if (centerIds.length > 0) {
    const { data: rpcCenters } = await supabase.rpc("get_parent_booking_centers", {
      p_center_ids: centerIds,
    });
    for (const c of (rpcCenters ?? []) as Array<{ id: string; name: string }>) {
      centerNameMap.set(c.id, c.name);
    }
  }

  const disputes = ((disputesRes.data ?? []) as DisputeRecord[]).map((d) => ({
    ...d,
    center_name: centerNameMap.get(d.center_id) ?? "Childcare Centre",
  }));

  return {
    data: {
      schemaReady: true,
      disputes,
      eligibleBookings: bookingRows.map((b) => ({
        id: String(b.id),
        centerName: centerNameMap.get(String(b.center_id)) ?? "Childcare Centre",
        startsAt: String(b.starts_at),
        status: String(b.status),
      })),
    },
    error: null,
  };
}

export async function getProviderDisputesPageData(
  providerId: string,
): Promise<QueryResult<{ schemaReady: boolean; disputes: DisputeRecord[] }>> {
  const supabase = await createClient();
  const { data: centers } = await supabase
    .from("daycare_centers")
    .select("id, name")
    .eq("provider_id", providerId);

  const centerList = centers ?? [];
  if (centerList.length === 0) {
    return { data: { schemaReady: true, disputes: [] }, error: null };
  }

  const centerNameMap = new Map(centerList.map((c) => [c.id, c.name]));
  const { data, error } = await supabase
    .from("disputes")
    .select(
      "id, booking_id, parent_id, center_id, category, priority, status, subject, description, resolution_summary, resolved_by, resolved_at, created_at, updated_at",
    )
    .in(
      "center_id",
      centerList.map((c) => c.id),
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (isMissingDisputeSchema(error)) {
    return { data: { schemaReady: false, disputes: [] }, error: null };
  }
  if (error) {
    return { data: { schemaReady: true, disputes: [] }, error: "Unable to load disputes right now." };
  }

  return {
    data: {
      schemaReady: true,
      disputes: ((data ?? []) as DisputeRecord[]).map((d) => ({
        ...d,
        center_name: centerNameMap.get(d.center_id) ?? "Your Centre",
      })),
    },
    error: null,
  };
}

export async function getAdminDisputesPageData(filters?: {
  status?: string;
  category?: string;
  priority?: string;
}): Promise<QueryResult<{ schemaReady: boolean; disputes: DisputeRecord[] }>> {
  const supabase = await createClient();
  let query = supabase
    .from("disputes")
    .select(
      "id, booking_id, parent_id, center_id, category, priority, status, subject, description, resolution_summary, resolved_by, resolved_at, created_at, updated_at, center:daycare_centers(name)",
    )
    .order("priority", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);

  if (filters?.status) query = query.eq("status", filters.status);
  if (filters?.category) query = query.eq("category", filters.category);
  if (filters?.priority) query = query.eq("priority", filters.priority);

  const { data, error } = await query;
  if (isMissingDisputeSchema(error)) {
    return { data: { schemaReady: false, disputes: [] }, error: null };
  }
  if (error) {
    return { data: { schemaReady: true, disputes: [] }, error: "Unable to load admin disputes queue." };
  }

  const normalized = ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const centerObj = Array.isArray(row.center) ? row.center[0] : row.center;
    const centerName =
      centerObj && typeof (centerObj as { name?: unknown }).name === "string"
        ? (centerObj as { name: string }).name
        : "Centre";
    return {
      ...(row as unknown as DisputeRecord),
      center_name: centerName,
    };
  });

  return { data: { schemaReady: true, disputes: normalized }, error: null };
}

export async function getDisputeDetailData(
  disputeId: string,
  viewerRole: "parent" | "provider" | "admin",
): Promise<
  QueryResult<{
    schemaReady: boolean;
    dispute: DisputeRecord | null;
    messages: DisputeMessageRecord[];
    auditLogs: DisputeAuditLogRecord[];
  }>
> {
  if (!isValidUuid(disputeId)) {
    return {
      data: { schemaReady: true, dispute: null, messages: [], auditLogs: [] },
      error: null,
    };
  }

  const supabase = await createClient();
  const [disputeRes, msgRes, auditRes] = await Promise.all([
    supabase
      .from("disputes")
      .select(
        "id, booking_id, parent_id, center_id, category, priority, status, subject, description, resolution_summary, resolved_by, resolved_at, created_at, updated_at",
      )
      .eq("id", disputeId)
      .maybeSingle(),
    supabase
      .from("dispute_messages")
      .select("id, dispute_id, sender_id, sender_role, is_internal_admin_note, message, created_at")
      .eq("dispute_id", disputeId)
      .order("created_at", { ascending: true }),
    viewerRole === "admin"
      ? supabase
          .from("dispute_audit_logs")
          .select("id, dispute_id, actor_id, actor_role, previous_status, new_status, action_summary, created_at")
          .eq("dispute_id", disputeId)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] as DisputeAuditLogRecord[], error: null }),
  ]);

  if (isMissingDisputeSchema(disputeRes.error)) {
    return {
      data: { schemaReady: false, dispute: null, messages: [], auditLogs: [] },
      error: null,
    };
  }

  if (disputeRes.error) {
    return {
      data: { schemaReady: true, dispute: null, messages: [], auditLogs: [] },
      error: "Unable to load dispute details right now.",
    };
  }

  const rawDispute = disputeRes.data as DisputeRecord | null;
  if (!rawDispute) {
    return {
      data: { schemaReady: true, dispute: null, messages: [], auditLogs: [] },
      error: null,
    };
  }

  const allMessages = (msgRes.data ?? []) as DisputeMessageRecord[];
  const visibleMessages =
    viewerRole === "admin"
      ? allMessages
      : allMessages.filter((m) => !m.is_internal_admin_note);

  return {
    data: {
      schemaReady: true,
      dispute: rawDispute,
      messages: visibleMessages,
      auditLogs: viewerRole === "admin" ? ((auditRes.data ?? []) as DisputeAuditLogRecord[]) : [],
    },
    error: null,
  };
}
