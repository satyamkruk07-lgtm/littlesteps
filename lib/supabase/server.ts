import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

/**
 * Creates a request-scoped Supabase server client for Server Components,
 * Server Actions, and Route Handlers using Next.js async `cookies()`.
 *
 * Always create a fresh client per request; never store it globally.
 */
export async function createClient() {
  const { url, publishableKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // `setAll` throws when called during Server Component rendering.
          // Session refresh and cookie persistence are handled by `proxy.ts`.
        }
      },
    },
  });
}
