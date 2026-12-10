import { createBrowserClient } from "@supabase/ssr";
import { AUTH_COOKIE_NAME } from "@/lib/supabase/auth-cookie";
import type { SupabasePublicConfig } from "@/lib/supabase/public-config";

/**
 * Supabase client in the browser, signed in with the session from the
 * `vs-auth` cookie the server set at sign-in. Used only for live updates:
 * pages load their data on the server. `config` is the public URL and anon
 * key from SupabaseConfigProvider (no other key ever reaches the browser).
 */
export function createSupabaseBrowserClient(config: SupabasePublicConfig) {
  return createBrowserClient(config.url, config.anonKey, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
  });
}
