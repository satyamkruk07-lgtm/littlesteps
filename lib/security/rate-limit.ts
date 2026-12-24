import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import {
  createDevMemoryStore,
  createUpstashRestStore,
  evaluateRateLimit,
  resolveTrustedClientIp,
  type AuthenticatedQuotaRpc,
  type DistributedCounterStore,
  type RateLimitAction,
  type RateLimitCheckResult,
} from "@/lib/security/rate-limit-core";

export {
  GENERIC_RATE_LIMIT_ERROR,
  GENERIC_RATE_LIMIT_UNAVAILABLE_ERROR,
  RATE_LIMIT_POLICIES,
  type RateLimitAction,
  type RateLimitCheckResult,
} from "@/lib/security/rate-limit-core";

let devOnlyStore: DistributedCounterStore | null = null;

function getDevOnlyStore(): DistributedCounterStore | null {
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  if (!devOnlyStore) {
    devOnlyStore = createDevMemoryStore();
  }
  return devOnlyStore;
}

function getConfiguredUpstashStore(): DistributedCounterStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return createUpstashRestStore(url, token);
}

export function getRateLimitStatus(): {
  upstashConfigured: boolean;
  degradedModeAllowed: boolean;
  nodeEnv: string | undefined;
} {
  return {
    upstashConfigured: Boolean(
      process.env.UPSTASH_REDIS_REST_URL?.trim() &&
        process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
    ),
    degradedModeAllowed: process.env.RATE_LIMIT_DEGRADED_MODE === "allow",
    nodeEnv: process.env.NODE_ENV,
  };
}

function buildPostgresQuotaAdapter(
  supabase: SupabaseClient | undefined,
): AuthenticatedQuotaRpc | null {
  if (!supabase) return null;
  return {
    async consume(action, limit, windowSeconds) {
      const { data, error } = await supabase.rpc(
        "consume_authenticated_rate_limit",
        {
          p_action: action,
          p_limit: limit,
          p_window_seconds: windowSeconds,
        },
      );
      if (error || !data) {
        return null;
      }
      const row = (Array.isArray(data) ? data[0] : data) as
        | { allowed?: boolean; remaining?: number; retry_after_seconds?: number }
        | undefined;
      if (!row || typeof row.allowed !== "boolean") {
        return null;
      }
      return {
        allowed: row.allowed,
        remaining: Number(row.remaining ?? 0),
        retryAfterSeconds: Number(row.retry_after_seconds ?? windowSeconds),
      };
    },
  };
}

export async function getTrustedClientIp(): Promise<string> {
  try {
    const headerStore = await headers();
    return resolveTrustedClientIp((name) => headerStore.get(name));
  } catch {
    return "unknown";
  }
}

export async function checkRateLimit(options: {
  action: RateLimitAction;
  subjectKey?: string;
  supabase?: SupabaseClient;
}): Promise<RateLimitCheckResult> {
  const identifier = options.subjectKey?.trim() || (await getTrustedClientIp());
  const redisStore = getConfiguredUpstashStore();
  const postgresQuota = buildPostgresQuotaAdapter(options.supabase);

  return await evaluateRateLimit({
    action: options.action,
    identifier,
    redisStore,
    postgresQuota,
    devStore: getDevOnlyStore(),
  });
}
