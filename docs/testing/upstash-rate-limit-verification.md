# Little Steps — Upstash Redis Rate-Limiting Verification Report

> **Security Notice:** Neither `UPSTASH_REDIS_REST_URL` nor `UPSTASH_REDIS_REST_TOKEN` values were printed, logged, or included anywhere in this report. `RATE_LIMIT_DEGRADED_MODE=allow` was **not** used.

---

## Verification Results

| # | Check | Measured Evidence | Status |
|---:|---|---|---|
| 1 | `UPSTASH_REDIS_REST_URL` in local `.env.local` | `urlPresent: true`, `urlValidHttps: true` (parsed as valid `https://` origin) | **PASS** |
| 2 | `UPSTASH_REDIS_REST_TOKEN` in local `.env.local` | `tokenPresent: true`, non-empty | **PASS** |
| 3 | `RATE_LIMIT_DEGRADED_MODE` disabled | `degradedModeConfigured: false` (not enabled locally) | **PASS** |
| 4 | Secret isolation in output/logs | Zero secret values printed or written to disk | **PASS** |
| 5 | Atomic Redis Lua `EVAL` implementation | Verified `INCR` + self-healing `TTL`/`EXPIRE` in [rate-limit-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit-core.ts); sequential counts `[1, 2, 3]` with `ttlPositiveBounded: true`; concurrent pair sorted `[1, 2]` with `bothTtlPositive: true` | **PASS** |
| 6 | Live Upstash REST `PING` health check | HTTP `200`, `pingOk: true` (`PONG` received) | **PASS** |
| 7 | Rate-limit allow & deny behavior (`NODE_ENV=production`) | Tested `signup` policy (`5/3600s`) against live Upstash via `evaluateRateLimit()`: requests 1–5 `allowed: true` (`remaining: 4→0`, `backend: "upstash_redis"`), request 6 **`allowed: false`** (`remaining: 0`, `backend: "upstash_redis"`) | **PASS** |
| 8 | Synthetic test-key cleanup | `DEL` returned HTTP `200`, `deletedCount: 3` (all 3 temporary keys removed) | **PASS** |
| 9 | Production fail-closed behavior | With `NODE_ENV: "production"`, no Redis store, no Postgres quota RPC, and no degraded mode: `allowed: false`, `backend: "fail_closed"` | **PASS** |
| 10 | Client-bundle credential leakage scan | Scanned `71` files under `.next/static`: `varNameHits: 0`, `secretValueHits: 0`. Source references appear exclusively inside [rate-limit.ts](file:///c:/Users/satya/Projects/little-steps/lib/security/rate-limit.ts) (`import "server-only"`); zero `NEXT_PUBLIC_UPSTASH*` references | **PASS** |
| 11 | Vercel Production & Preview env verification | No local `vercel` CLI or `.vercel/project.json` linkage exists; owner must verify `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are saved in Vercel **Production** and **Preview** (and `RATE_LIMIT_DEGRADED_MODE` is unset) | **BLOCKED** |

---

## Restrictions Honored

- No `git commit`, `git push`, or Vercel deployment was performed.
- No Supabase migrations or remote database records were modified.
- No `RATE_LIMIT_DEGRADED_MODE=allow` flag was set or tested in production config.
- Zero credentials, URLs, or tokens were exposed.
