import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./env";

/**
 * Refreshes the Supabase Auth cookie session on incoming requests and validates
 * JWT claims via `supabase.auth.getClaims()`.
 *
 * Returns the `NextResponse` carrying updated request/response cookies and
 * anti-caching headers so browser and server stay synchronized.
 */
export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = getSupabaseEnv();
  const appliedHeaders: Record<string, string> = {};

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
          supabaseResponse.cookies.set(name, value, options);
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
  await supabase.auth.getClaims();

  return supabaseResponse;
}
