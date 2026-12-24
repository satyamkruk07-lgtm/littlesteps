const LOCAL_DEV_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function isLocalHostCandidate(hostValue: string): boolean {
  const bare = hostValue.toLowerCase().split(":")[0] ?? "";
  return (
    LOCAL_DEV_HOSTNAMES.has(bare) ||
    LOCAL_DEV_HOSTNAMES.has(hostValue.toLowerCase()) ||
    hostValue.toLowerCase().startsWith("[::1]")
  );
}

function normalizeOrigin(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || /[\r\n\0\s@]/.test(trimmed)) return null;

  const withProto =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : isLocalHostCandidate(trimmed)
        ? `http://${trimmed}`
        : `https://${trimmed}`;

  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function parseCleanHostHeader(rawHeader: string | null | undefined): string | null {
  if (!rawHeader) return null;
  // Reject multi-host lists, whitespace, credentials, path chars, or control chars.
  if (/[,@\s/\\?#\r\n\0]/.test(rawHeader)) {
    return null;
  }
  const trimmed = rawHeader.trim().toLowerCase();
  if (!trimmed) return null;
  if (!/^(?:\[::1\]|[a-z0-9.-]+)(?::\d{1,5})?$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export interface ResolveTrustedOriginInput {
  env?: Record<string, string | undefined>;
  forwardedHost?: string | null;
  host?: string | null;
  forwardedProto?: string | null;
}

/**
 * Resolves a canonical trusted origin without blindly trusting request-controlled
 * `Host` / `X-Forwarded-Host` headers.
 */
export function resolveTrustedOrigin(
  input: ResolveTrustedOriginInput = {},
): string {
  const env = input.env ?? process.env;
  const isProd = env.NODE_ENV === "production";

  const configuredOrigin =
    normalizeOrigin(env.APP_BASE_URL) ??
    normalizeOrigin(env.NEXT_PUBLIC_APP_URL) ??
    (env.VERCEL_ENV === "production"
      ? normalizeOrigin(env.VERCEL_PROJECT_PRODUCTION_URL)
      : null) ??
    (env.VERCEL_ENV === "preview"
      ? (normalizeOrigin(env.VERCEL_URL) ??
        normalizeOrigin(env.VERCEL_BRANCH_URL))
      : null);

  if (configuredOrigin) {
    return configuredOrigin;
  }

  const allowlistedHosts = new Set<string>();
  const extraTrusted = (env.TRUSTED_APP_ORIGINS ?? "")
    .split(",")
    .map((item) => normalizeOrigin(item))
    .filter((v): v is string => Boolean(v));

  for (const origin of extraTrusted) {
    try {
      allowlistedHosts.add(new URL(origin).host.toLowerCase());
    } catch {
      // Ignore invalid allowlist entry.
    }
  }

  const headerHost =
    parseCleanHostHeader(input.forwardedHost) ??
    parseCleanHostHeader(input.host);

  if (headerHost) {
    if (allowlistedHosts.has(headerHost)) {
      const proto = input.forwardedProto === "http" ? "http" : "https";
      return `${proto}://${headerHost}`;
    }

    if (!isProd && isLocalHostCandidate(headerHost)) {
      const proto = input.forwardedProto === "https" ? "https" : "http";
      return `${proto}://${headerHost}`;
    }
  }

  if (!isProd) {
    return "http://localhost:3000";
  }

  throw new Error(
    "Missing trusted application origin (configure APP_BASE_URL in production).",
  );
}
