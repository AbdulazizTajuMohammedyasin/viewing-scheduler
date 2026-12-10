// Connections to the running local stack, for tests.
//
// Settings come from .env.local, written by `npm run env:local` from the
// stack's per-clone secrets. Nothing here prints secret values.
import { existsSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

const ENV_FILE = ".env.local";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Start the stack and run \`npm run env:local\`.`);
  }
  return value;
}

if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

export const stack = {
  url: requireEnv("SUPABASE_URL"),
  anonKey: requireEnv("SUPABASE_ANON_KEY"),
  serviceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  databaseUrl: requireEnv("DATABASE_URL"),
};

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

/** API client without a login (the `anon` role), as any browser would have. */
export function anonClient(): SupabaseClient {
  return createClient(stack.url, stack.anonKey, clientOptions);
}

/** Server-only client that bypasses row-level security. Used for test setup. */
export function serviceClient(): SupabaseClient {
  return createClient(stack.url, stack.serviceRoleKey, clientOptions);
}

/** API client logged in as the given user. */
export async function signedInClient(email: string, password: string): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return client;
}

/** Direct database connection as `postgres` (bypasses RLS). For fixtures and catalog checks. */
export function dbPool(): pg.Pool {
  return new pg.Pool({ connectionString: stack.databaseUrl, max: 2 });
}
