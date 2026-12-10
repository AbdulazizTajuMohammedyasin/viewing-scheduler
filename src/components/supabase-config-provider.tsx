"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { SupabasePublicConfig } from "@/lib/supabase/public-config";

const SupabaseConfigContext = createContext<SupabasePublicConfig | null>(null);

/**
 * Hands the public Supabase settings, read by the server at request time, to
 * Client Components. The root layout renders it with the values as props; React
 * sends them to the browser as part of the page.
 */
export function SupabaseConfigProvider({
  config,
  children,
}: {
  config: SupabasePublicConfig;
  children: ReactNode;
}) {
  return <SupabaseConfigContext value={config}>{children}</SupabaseConfigContext>;
}

/** The public Supabase settings, for creating the browser's Supabase client. */
export function useSupabaseConfig(): SupabasePublicConfig {
  const config = useContext(SupabaseConfigContext);
  if (!config) throw new Error("useSupabaseConfig must be used inside SupabaseConfigProvider");
  return config;
}
