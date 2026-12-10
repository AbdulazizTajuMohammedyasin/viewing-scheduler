import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME } from "./auth-cookie";

/** Supabase as seen from server code: the internal address in Docker, localhost on the host. */
export function serverSupabaseSettings(): { url: string; anonKey: string } {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set (see .env.example).");
  }
  return { url, anonKey };
}

/**
 * A Supabase client for Server Components and Server Actions that acts as the
 * logged-in user (session from the cookie). Every query it makes goes through
 * row-level security as that user; it never has more rights than the user.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  const { url, anonKey } = serverSupabaseSettings();
  return createServerClient(url, anonKey, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot set cookies. proxy.ts refreshes the session
          // on every request, so nothing is lost here.
        }
      },
    },
  });
}
