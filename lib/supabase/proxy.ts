import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isProtectedPath, sanitizeInternalRedirect } from "@/lib/auth/redirects";
import { getSupabaseEnv } from "./env";

export const EPHEMERAL_SESSION_COOKIE = "ls_session_ephemeral";

/**
 * Refreshes the Supabase Auth cookie session on incoming requests, validates
 * JWT claims via `supabase.auth.getClaims()`, and performs an optimistic
 * unauthenticated redirect for protected `/parent`, `/provider`, and `/admin` routes.
 *
 * Role verification itself is performed securely against the database inside
 * Server Components, Layouts, Server Actions, and Route Handlers (`lib/auth/roles.ts`).
 */
export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = getSupabaseEnv();
  const appliedHeaders: Record<string, string> = {};
  const isEphemeral =
    request.cookies.get(EPHEMERAL_SESSION_COOKIE)?.value === "1";

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        const previousCookies = supabaseResponse.cookies.getAll();

        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({
          request,
        });

        previousCookies.forEach((cookie) => {
          supabaseResponse.cookies.set(cookie);
        });

        cookiesToSet.forEach(({ name, value, options }) => {
          const effectiveOptions = isEphemeral
            ? { ...options, maxAge: undefined, expires: undefined }
            : options;
          supabaseResponse.cookies.set(name, value, effectiveOptions);
        });

        Object.assign(appliedHeaders, headers);
        Object.entries(appliedHeaders).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  // Do not execute logic between `createServerClient` and `getClaims()`.
  // `getClaims()` validates the JWT signature (locally via JWKS for asymmetric
  // signing keys) and refreshes expired sessions via `setAll`.
  const { data, error } = await supabase.auth.getClaims();
  const hasAuthenticatedUser = !error && Boolean(data?.claims?.sub);
  const { pathname, search } = request.nextUrl;

  if (isProtectedPath(pathname) && !hasAuthenticatedUser) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    const requestedPath = sanitizeInternalRedirect(`${pathname}${search}`);
    loginUrl.search = requestedPath
      ? `?next=${encodeURIComponent(requestedPath)}`
      : "";

    const redirectResponse = NextResponse.redirect(loginUrl);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    Object.entries(appliedHeaders).forEach(([key, value]) => {
      redirectResponse.headers.set(key, value);
    });
    redirectResponse.headers.set("Cache-Control", "private, no-store");
    return redirectResponse;
  }

  return supabaseResponse;
}
