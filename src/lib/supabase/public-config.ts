import "server-only";
import { connection } from "next/server";

/**
 * The two Supabase settings the browser needs: the API address as the browser
 * sees it, and the anon key. The anon key is public by design; what a request
 * made with it may do is decided by row-level security in the database.
 */
export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

/**
 * Reads the public Supabase settings from the server's environment at request
 * time. They are not NEXT_PUBLIC_ variables, so they are never written into the
 * JavaScript files at build time: one image works for every clone, each with
 * its own generated keys.
 *
 * In Docker, docker/app/start.sh sets SUPABASE_ANON_KEY from the stack's
 * secrets when the container starts; on the host, `npm run env:local` writes
 * both values into .env.local.
 *
 * Only these two values are returned. The service-role key and other secrets
 * are never read here.
 */
export async function getSupabasePublicConfig(): Promise<SupabasePublicConfig> {
  // Render on every request, never ahead of time during `next build`, so the
  // values come from the running server.
  await connection();

  const url = process.env.SUPABASE_PUBLIC_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "SUPABASE_PUBLIC_URL and SUPABASE_ANON_KEY must be set. In Docker they are set by the app container; " +
        "on the host, start the stack and run `npm run env:local`.",
    );
  }
  return { url, anonKey };
}
