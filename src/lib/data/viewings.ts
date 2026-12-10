import "server-only";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** A viewing as the pages show it. `applicantName` is null for landlords. */
export interface ViewingSummary {
  id: string;
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "cancelled";
  propertyAddress: string;
  propertyPostcode: string;
  agentName: string;
  applicantName: string | null;
}

interface ViewingRow {
  id: string;
  starts_at: string;
  ends_at: string;
  status: "scheduled" | "cancelled";
  property: { address_line: string; postcode: string } | null;
  agent: { full_name: string } | null;
  applicant?: { full_name: string } | null;
}

/**
 * Upcoming viewings the user may see. The query does not filter by agency or
 * role itself: row-level security returns only the rows this user is allowed
 * to read (admin: agency; agent: own diary; landlord: own properties).
 * Landlords are not asked for applicant details at all.
 */
export async function upcomingViewings(user: CurrentUser, limit = 50): Promise<ViewingSummary[]> {
  const supabase = await createSupabaseServerClient();
  const columns =
    "id, starts_at, ends_at, status, property:properties(address_line, postcode), agent:profiles(full_name)" +
    (user.role === "landlord" ? "" : ", applicant:applicants(full_name)");
  const { data, error } = await supabase
    .from("viewings")
    .select(columns)
    .gte("ends_at", new Date().toISOString())
    .order("starts_at")
    .limit(limit);
  if (error) throw new Error(`Could not load viewings: ${error.message}`);

  return (data as unknown as ViewingRow[]).map((row) => ({
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    propertyAddress: row.property?.address_line ?? "",
    propertyPostcode: row.property?.postcode ?? "",
    agentName: row.agent?.full_name ?? "",
    applicantName: row.applicant?.full_name ?? null,
  }));
}
