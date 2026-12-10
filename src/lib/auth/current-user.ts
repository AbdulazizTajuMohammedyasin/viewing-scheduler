import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AppRole = "admin" | "agent" | "landlord";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  agencyId: string;
  agencyName: string;
}

interface ProfileRow {
  full_name: string;
  role: AppRole;
  agency_id: string;
  agency: { name: string } | null;
}

/** The start page of each role. */
export function homeFor(role: AppRole): string {
  return role === "landlord" ? "/viewings" : "/calendar";
}

/**
 * The logged-in user with their role and agency, or null when there is no
 * session or the login has no profile. Read through RLS as the user; cached
 * for the duration of one request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("full_name, role, agency_id, agency:agencies(name)")
    .eq("id", user.id)
    .maybeSingle();
  const profile = data as ProfileRow | null;
  if (!profile) return null;

  return {
    id: user.id,
    email: user.email ?? "",
    fullName: profile.full_name,
    role: profile.role,
    agencyId: profile.agency_id,
    agencyName: profile.agency?.name ?? "",
  };
});

/**
 * For pages: the logged-in user, or a redirect to /login. With `roles`, users
 * of any other role are sent to their own start page instead (for example a
 * landlord who types /calendar). This only decides which page to show; the
 * database decides what data the user can read or change.
 */
export async function requireUser(roles?: AppRole[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}
