import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

export interface CreateServerClientOptions {
  ephemeralSession?: boolean;
}

/**
 * Creates a request-scoped Supabase server client for Server Components,
 * Server Actions, and Route Handlers using Next.js async `cookies()`.
 *
 * Always create a fresh client per request; never store it globally.
 */
export async function createClient(options: CreateServerClientOptions = {}) {
  const { url, publishableKey } = getSupabaseEnv();
  const cookieStore = await cookies();
  const ephemeralSession = options.ephemeralSession === true;

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
            const effectiveOptions = ephemeralSession
              ? { ...cookieOptions, maxAge: undefined, expires: undefined }
              : cookieOptions;
            cookieStore.set(name, value, effectiveOptions);
          });
        } catch {
          // `setAll` throws when called during Server Component rendering.
          // Session refresh and cookie persistence are handled by `proxy.ts`.
        }
      },
    },
  });
}
