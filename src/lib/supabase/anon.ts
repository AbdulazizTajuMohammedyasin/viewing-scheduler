import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverSupabaseSettings } from "./server";

/**
 * A Supabase client without a login (the `anon` role), for the applicant's
 * pages. Applicants have no account: the token from their link is the only
 * key, and the database functions check it on every call. No cookies are read
 * or written, so a staff member opening an applicant link is not treated as
 * signed in either.
 */
export function createSupabaseAnonClient(): SupabaseClient {
  const { url, anonKey } = serverSupabaseSettings();
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
