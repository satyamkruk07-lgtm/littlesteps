import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export type SecurityEventCategory =
  | "auth_failed"
  | "auth_duplicate_signup"
  | "access_denied"
  | "inactive_admin_blocked"
  | "rate_limit_blocked"
  | "host_validation_rejected"
  | "signed_url_issued"
  | "signed_url_denied"
  | "upload_rejected"
  | "consent_recorded"
  | "consent_withdrawn"
  | "privacy_export_requested"
  | "privacy_deletion_requested"
  | "payment_abuse_blocked"
  | "moderation_action";

const FORBIDDEN_METADATA_KEYS = new Set([
  "password",
  "token",
  "jwt",
  "access_token",
  "refresh_token",
  "secret",
  "service_role_key",
  "signedurl",
  "signed_url",
  "url",
  "email",
  "phone",
  "full_name",
  "first_name",
  "child_name",
  "comment",
  "description",
  "bio",
  "idempotency_key",
  "idempotencykey",
]);

function hashActor(actorId: string | null | undefined): string | null {
  if (!actorId) return null;
  return createHash("sha256").update(actorId).digest("hex").slice(0, 16);
}

/**
 * Strips any sensitive keys or raw URL/token values from audit metadata before logging.
 */
export function sanitizeSecurityMetadata(
  raw: Record<string, string | number | boolean | null | undefined> | undefined,
): Record<string, string | number | boolean | null> {
  if (!raw) return {};
  const cleaned: Record<string, string | number | boolean | null> = {};

  for (const [key, val] of Object.entries(raw)) {
    const normalizedKey = key.toLowerCase().trim();
    if (
      FORBIDDEN_METADATA_KEYS.has(normalizedKey) ||
      normalizedKey.includes("secret") ||
      normalizedKey.includes("token") ||
      normalizedKey.includes("password") ||
      normalizedKey.includes("signed")
    ) {
      cleaned[key] = "[REDACTED]";
      continue;
    }

    if (typeof val === "string") {
      if (/https?:\/\/[^\s]+token=/i.test(val) || /^eyJ[A-Za-z0-9_-]+\./.test(val)) {
        cleaned[key] = "[REDACTED]";
      } else {
        cleaned[key] = val.slice(0, 120);
      }
    } else if (typeof val === "number" || typeof val === "boolean" || val === null) {
      cleaned[key] = val;
    }
  }

  return cleaned;
}

export interface SecurityEventInput {
  category: SecurityEventCategory;
  outcome: "allow" | "deny" | "error" | "info";
  actorId?: string | null;
  actorRole?: string | null;
  correlationId?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export interface StructuredSecurityEvent {
  correlationId: string;
  timestamp: string;
  category: SecurityEventCategory;
  outcome: "allow" | "deny" | "error" | "info";
  actorHash: string | null;
  actorRole: string | null;
  metadata: Record<string, string | number | boolean | null>;
}

export function buildStructuredSecurityEvent(
  input: SecurityEventInput,
): StructuredSecurityEvent {
  return {
    correlationId: input.correlationId ?? randomUUID(),
    timestamp: new Date().toISOString(),
    category: input.category,
    outcome: input.outcome,
    actorHash: hashActor(input.actorId),
    actorRole: input.actorRole ?? null,
    metadata: sanitizeSecurityMetadata(input.metadata),
  };
}

/**
 * Emits a privacy-preserving structured security log line and optionally notifies
 * an external log/anomaly webhook when configured (never blocks user flows on sink outage).
 */
export async function recordSecurityEvent(
  input: SecurityEventInput,
  options?: { supabase?: SupabaseClient; persistDb?: boolean },
): Promise<StructuredSecurityEvent> {
  const event = buildStructuredSecurityEvent(input);

  // Structured stdout logging captures zero raw PII, passwords, tokens, or signed URLs.
  if (input.outcome === "deny" || input.outcome === "error") {
    console.warn("[security-event]", JSON.stringify(event));
  } else {
    console.info("[security-event]", JSON.stringify(event));
  }

  if (options?.persistDb && options.supabase) {
    try {
      await options.supabase.rpc("record_security_event", {
        p_category: event.category,
        p_outcome: event.outcome,
        p_correlation_id: event.correlationId,
        p_metadata: event.metadata,
      });
    } catch {
      // Fail-open on optional logging if proposed SQL 20261224030000 is not yet applied.
    }
  }

  const sinkUrl = process.env.SECURITY_LOG_WEBHOOK_URL?.trim();
  if (sinkUrl) {
    try {
      await fetch(sinkUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.SECURITY_LOG_WEBHOOK_TOKEN?.trim()
            ? {
                Authorization: `Bearer ${process.env.SECURITY_LOG_WEBHOOK_TOKEN.trim()}`,
              }
            : {}),
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(2000),
        cache: "no-store",
      });
    } catch {
      // Never block application workflow if external log drain is unreachable.
    }
  }

  return event;
}

/**
 * Records non-sensitive audit telemetry around server-side `createSignedUrl()` issuance.
 * Strictly prohibits storing raw signed URLs, auth tokens, or document contents.
 */
export async function recordSignedUrlAudit(input: {
  supabase: SupabaseClient;
  actorId: string;
  actorRole: "provider" | "admin";
  documentId: string;
  bucket: string;
  targetProviderId?: string | null;
  expirySeconds: number;
  outcome: "allow" | "deny" | "error";
  reason?: string;
}): Promise<string> {
  const correlationId = randomUUID();

  try {
    await input.supabase.rpc("record_document_access_log", {
      p_document_id: input.documentId,
      p_bucket_id: input.bucket,
      p_target_provider_id: input.targetProviderId ?? null,
      p_expiry_seconds: input.expirySeconds,
      p_outcome: input.outcome,
      p_correlation_id: correlationId,
      p_reason: input.reason ?? null,
    });
  } catch {
    // Fallback cleanly to redacted stdout telemetry when SQL 20261224030000 is pending.
  }

  await recordSecurityEvent({
    category: input.outcome === "allow" ? "signed_url_issued" : "signed_url_denied",
    outcome: input.outcome,
    actorId: input.actorId,
    actorRole: input.actorRole,
    correlationId,
    metadata: {
      documentId: input.documentId,
      bucket: input.bucket,
      expirySeconds: input.expirySeconds,
      reason: input.reason ?? undefined,
    },
  });

  return correlationId;
}
