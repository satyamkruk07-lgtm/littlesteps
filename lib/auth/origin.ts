import { headers } from "next/headers";
import { resolveTrustedOrigin } from "@/lib/auth/trusted-origin";

export { resolveTrustedOrigin, type ResolveTrustedOriginInput } from "@/lib/auth/trusted-origin";

/**
 * Resolves the trusted application origin for authentication redirects and
 * links, refusing arbitrary request-supplied host headers.
 */
export async function getRequestOrigin(): Promise<string> {
  const headerStore = await headers();
  return resolveTrustedOrigin({
    forwardedHost: headerStore.get("x-forwarded-host"),
    host: headerStore.get("host"),
    forwardedProto: headerStore.get("x-forwarded-proto"),
  });
}
