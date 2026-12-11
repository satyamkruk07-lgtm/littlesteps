import type { ResolvedRole } from "@/types/auth";

const PROTECTED_PREFIXES = ["/parent", "/provider", "/admin"] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Validates candidate post-auth redirect destinations to prevent open-redirect
 * attacks, protocol-relative URLs, encoded traversal, or external hosts.
 */
export function sanitizeInternalRedirect(
  rawNext: string | null | undefined,
): string | null {
  if (!rawNext) {
    return null;
  }

  const candidate = rawNext.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//")) {
    return null;
  }

  if (
    candidate.startsWith("/\\") ||
    /[\r\n\0]/.test(candidate) ||
    /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(candidate.split("?")[0] ?? "") ||
    /%2e/i.test(candidate.split("?")[0] ?? "")
  ) {
    return null;
  }

  try {
    const parsed = new URL(candidate, "https://littlesteps.local");
    if (parsed.origin !== "https://littlesteps.local") {
      return null;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export function getDefaultRouteForRole(role: ResolvedRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "provider":
      return "/provider";
    case "parent":
      return "/parent";
    case "unassigned":
      return "/unauthorized?reason=unassigned";
  }
}

function isPathAllowedForRole(pathname: string, role: ResolvedRole): boolean {
  if (role === "unassigned") {
    return false;
  }

  if (pathname === "/reset-password" || pathname.startsWith("/reset-password/")) {
    return true;
  }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return role === "admin";
  }

  if (pathname === "/provider" || pathname.startsWith("/provider/")) {
    return role === "provider";
  }

  if (pathname === "/parent" || pathname.startsWith("/parent/")) {
    return role === "parent";
  }

  return (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/unauthorized"
  );
}

/**
 * Resolves the safe post-authentication redirect path based strictly on the
 * server-verified database role. Unauthorized `next` hints are discarded.
 */
export function resolvePostAuthDestination(
  role: ResolvedRole,
  requestedNext?: string | null,
): string {
  const safeNext = sanitizeInternalRedirect(requestedNext);
  if (safeNext) {
    const pathname = safeNext.split("?")[0] ?? "/";
    if (isPathAllowedForRole(pathname, role) && pathname !== "/login" && pathname !== "/signup") {
      return safeNext;
    }
  }

  return getDefaultRouteForRole(role);
}
