import { headers } from "next/headers";

/**
 * Resolves the trusted request origin from server headers so email verification
 * and recovery links always return to the active deployment host.
 */
export async function getRequestOrigin(): Promise<string> {
  const headerStore = await headers();
  const forwardedHost = headerStore.get("x-forwarded-host");
  const host = forwardedHost || headerStore.get("host");

  if (!host) {
    return "http://localhost:3000";
  }

  const cleanHost = host.split(",")[0]?.trim() ?? "localhost:3000";
  const forwardedProto = headerStore.get("x-forwarded-proto");
  const isLocal =
    cleanHost.startsWith("localhost") ||
    cleanHost.startsWith("127.0.0.1") ||
    cleanHost.startsWith("[::1]");

  const protocol =
    forwardedProto === "https" || forwardedProto === "http"
      ? forwardedProto
      : isLocal
        ? "http"
        : "https";

  return `${protocol}://${cleanHost}`;
}
