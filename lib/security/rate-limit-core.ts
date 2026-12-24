import { createHash } from "node:crypto";

export type RateLimitAction =
  | "login"
  | "signup"
  | "forgot_password"
  | "verification_resend"
  | "reset_password"
  | "booking_create"
  | "booking_cancel"
  | "subscription_create"
  | "demo_payment_attempt"
  | "review_create"
  | "provider_mutation"
  | "admin_mutation"
  | "search"
  | "data_export"
  | "account_deletion"
  | "consent_update";

export interface RateLimitPolicy {
  limit: number;
  windowSeconds: number;
  scope: "ip" | "account" | "user";
}

export const RATE_LIMIT_POLICIES: Record<RateLimitAction, RateLimitPolicy> = {
  login: { limit: 10, windowSeconds: 60, scope: "ip" },
  signup: { limit: 5, windowSeconds: 3600, scope: "ip" },
  forgot_password: { limit: 5, windowSeconds: 3600, scope: "ip" },
  verification_resend: { limit: 5, windowSeconds: 3600, scope: "account" },
  reset_password: { limit: 5, windowSeconds: 3600, scope: "user" },
  booking_create: { limit: 10, windowSeconds: 3600, scope: "user" },
  booking_cancel: { limit: 15, windowSeconds: 3600, scope: "user" },
  subscription_create: { limit: 10, windowSeconds: 3600, scope: "user" },
  demo_payment_attempt: { limit: 10, windowSeconds: 3600, scope: "user" },
  review_create: { limit: 5, windowSeconds: 3600, scope: "user" },
  provider_mutation: { limit: 40, windowSeconds: 3600, scope: "user" },
  admin_mutation: { limit: 90, windowSeconds: 3600, scope: "user" },
  search: { limit: 60, windowSeconds: 60, scope: "ip" },
  data_export: { limit: 3, windowSeconds: 86400, scope: "user" },
  account_deletion: { limit: 5, windowSeconds: 86400, scope: "user" },
  consent_update: { limit: 20, windowSeconds: 3600, scope: "user" },
};

export const GENERIC_RATE_LIMIT_ERROR =
  "Too many requests right now. Please wait a moment before trying again.";

export const GENERIC_RATE_LIMIT_UNAVAILABLE_ERROR =
  "Request protection is temporarily unavailable. Please try again in a few minutes.";

export interface RateLimitStoreResult {
  count: number;
  ttlSeconds: number;
}

export interface DistributedCounterStore {
  increment(key: string, windowSeconds: number): Promise<RateLimitStoreResult>;
}

export interface AuthenticatedQuotaRpc {
  consume(
    action: RateLimitAction,
    limit: number,
    windowSeconds: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number } | null>;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend: "upstash_redis" | "postgres_rpc" | "dev_memory" | "fail_closed" | "degraded_allow";
  message?: string;
}

const IPV4_OR_V6_PATTERN =
  /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{2,45})$/;

function extractSingleIp(raw: string | null | undefined, takeLast: boolean): string | null {
  if (!raw) return null;
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const candidate = takeLast ? parts[parts.length - 1] : parts[0];
  if (!candidate || candidate.length > 64) return null;
  if (!IPV4_OR_V6_PATTERN.test(candidate)) return null;
  return candidate;
}

/**
 * Extracts client IP safely without trusting spoofable leftmost `X-Forwarded-For` values.
 * Prefers platform-managed headers (`x-vercel-forwarded-for`, `cf-connecting-ip`,
 * `x-real-ip`) and falls back only to the rightmost proxy-appended hop.
 */
export function resolveTrustedClientIp(
  getHeader: (name: string) => string | null | undefined,
): string {
  const platformVercelIp = extractSingleIp(getHeader("x-vercel-forwarded-for"), false);
  if (platformVercelIp) return platformVercelIp;

  const cfIp = extractSingleIp(getHeader("cf-connecting-ip"), false);
  if (cfIp) return cfIp;

  const realIp = extractSingleIp(getHeader("x-real-ip"), false);
  if (realIp) return realIp;

  // Never trust client-prepended leftmost entries; take rightmost proxy hop if present.
  const proxyHop = extractSingleIp(getHeader("x-forwarded-for"), true);
  if (proxyHop) return proxyHop;

  return "unknown";
}

export function hashRateLimitSubject(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/**
 * Non-production fallback store strictly isolated from NODE_ENV === "production".
 */
export function createDevMemoryStore(nowMs: () => number = () => Date.now()): DistributedCounterStore {
  const map = new Map<string, { count: number; expiresAtMs: number }>();

  return {
    async increment(key: string, windowSeconds: number): Promise<RateLimitStoreResult> {
      const now = nowMs();
      const existing = map.get(key);
      if (!existing || now >= existing.expiresAtMs) {
        const expiresAtMs = now + windowSeconds * 1000;
        map.set(key, { count: 1, expiresAtMs });
        return { count: 1, ttlSeconds: windowSeconds };
      }
      existing.count += 1;
      return {
        count: existing.count,
        ttlSeconds: Math.max(1, Math.ceil((existing.expiresAtMs - now) / 1000)),
      };
    },
  };
}

const ATOMIC_FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if current == 1 or ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`.trim();

/**
 * Distributed Upstash Redis store executing a single atomic Lua EVAL transaction
 * (`INCR` + self-healing `TTL`/`EXPIRE`) so concurrent requests cannot race or leave
 * permanent unexpiring keys.
 */
export function createUpstashRestStore(
  restUrl: string,
  restToken: string,
): DistributedCounterStore {
  const cleanUrl = restUrl.trim().replace(/\/+$/, "");

  return {
    async increment(key: string, windowSeconds: number): Promise<RateLimitStoreResult> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(`${cleanUrl}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${restToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            "EVAL",
            ATOMIC_FIXED_WINDOW_LUA,
            "1",
            key,
            String(windowSeconds),
          ]),
          signal: controller.signal,
          cache: "no-store",
        });

        if (!res.ok) {
          throw new Error(`Upstash REST status ${res.status}`);
        }

        const payload = (await res.json()) as {
          result?: [number | string, number | string];
          error?: string;
        };
        if (payload?.error || !Array.isArray(payload?.result) || payload.result.length < 2) {
          throw new Error("Upstash Lua EVAL error");
        }

        const count = Number(payload.result[0] ?? 0);
        const ttl = Number(payload.result[1] ?? windowSeconds);
        return {
          count,
          ttlSeconds: ttl > 0 ? ttl : windowSeconds,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export async function evaluateRateLimit(input: {
  action: RateLimitAction;
  identifier: string;
  env?: Record<string, string | undefined>;
  redisStore?: DistributedCounterStore | null;
  postgresQuota?: AuthenticatedQuotaRpc | null;
  devStore?: DistributedCounterStore | null;
}): Promise<RateLimitCheckResult> {
  const policy = RATE_LIMIT_POLICIES[input.action];
  const env = input.env ?? process.env;
  const isProd = env.NODE_ENV === "production";
  const allowDegraded = env.RATE_LIMIT_DEGRADED_MODE === "allow";
  const namespacedKey = `ls:rl:${input.action}:${hashRateLimitSubject(input.identifier)}`;

  // 1. Primary: Distributed Redis store (Upstash REST or injected shared test store)
  if (input.redisStore) {
    try {
      const res = await input.redisStore.increment(namespacedKey, policy.windowSeconds);
      if (res.count > policy.limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: res.ttlSeconds,
          backend: "upstash_redis",
          message: GENERIC_RATE_LIMIT_ERROR,
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, policy.limit - res.count),
        retryAfterSeconds: res.ttlSeconds,
        backend: "upstash_redis",
      };
    } catch {
      if (isProd && !allowDegraded) {
        // Fall through to Postgres authenticated RPC if scoped to user, else fail closed.
      }
    }
  }

  // 2. Secondary distributed backend: Atomic Postgres quota RPC for authenticated user actions
  if (policy.scope === "user" && input.postgresQuota) {
    try {
      const pgRes = await input.postgresQuota.consume(
        input.action,
        policy.limit,
        policy.windowSeconds,
      );
      if (pgRes) {
        return {
          allowed: pgRes.allowed,
          remaining: pgRes.remaining,
          retryAfterSeconds: pgRes.retryAfterSeconds,
          backend: "postgres_rpc",
          message: pgRes.allowed ? undefined : GENERIC_RATE_LIMIT_ERROR,
        };
      }
    } catch {
      if (isProd && !allowDegraded) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: policy.windowSeconds,
          backend: "fail_closed",
          message: GENERIC_RATE_LIMIT_UNAVAILABLE_ERROR,
        };
      }
    }
  }

  // 3. Production fail-safe guard: NEVER use module-level in-memory fallback in production
  if (isProd) {
    if (allowDegraded) {
      return {
        allowed: true,
        remaining: policy.limit,
        retryAfterSeconds: policy.windowSeconds,
        backend: "degraded_allow",
      };
    }
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: policy.windowSeconds,
      backend: "fail_closed",
      message: GENERIC_RATE_LIMIT_UNAVAILABLE_ERROR,
    };
  }

  // 4. Non-production development/test store only
  const devStore = input.devStore;
  if (devStore) {
    const res = await devStore.increment(namespacedKey, policy.windowSeconds);
    return {
      allowed: res.count <= policy.limit,
      remaining: Math.max(0, policy.limit - res.count),
      retryAfterSeconds: res.ttlSeconds,
      backend: "dev_memory",
      message: res.count <= policy.limit ? undefined : GENERIC_RATE_LIMIT_ERROR,
    };
  }

  return {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: policy.windowSeconds,
    backend: "fail_closed",
    message: GENERIC_RATE_LIMIT_UNAVAILABLE_ERROR,
  };
}
