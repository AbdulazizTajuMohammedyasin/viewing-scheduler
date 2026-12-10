import "server-only";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** A viewing as the pages show it. `applicantName` is null for landlords. */
export interface ViewingSummary {
  id: string;
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "cancelled";
  agentId: string;
  propertyAddress: string;
  propertyPostcode: string;
  agentName: string;
  applicantName: string | null;
}

export interface AgentOption {
  id: string;
  fullName: string;
}

interface ViewingRow {
  id: string;
  starts_at: string;
  ends_at: string;
  status: "scheduled" | "cancelled";
  agent_id: string;
  property: { address_line: string; postcode: string } | null;
  agent: { full_name: string } | null;
  applicant?: { full_name: string } | null;
}

// None of these queries filter by agency or role themselves: row-level
// security returns only the rows this user may read (admin: agency; agent:
// own diary; landlord: own properties). Landlords are not asked for applicant
// details at all.
function viewingColumns(user: CurrentUser): string {
  return (
    "id, starts_at, ends_at, status, agent_id, property:properties(address_line, postcode), agent:profiles(full_name)" +
    (user.role === "landlord" ? "" : ", applicant:applicants(full_name)")
  );
}

function toSummary(row: ViewingRow): ViewingSummary {
  return {
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    agentId: row.agent_id,
    propertyAddress: row.property?.address_line ?? "",
    propertyPostcode: row.property?.postcode ?? "",
    agentName: row.agent?.full_name ?? "",
    applicantName: row.applicant?.full_name ?? null,
  };
}

/** Upcoming viewings the user may see. */
export async function upcomingViewings(user: CurrentUser, limit = 50): Promise<ViewingSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("viewings")
    .select(viewingColumns(user))
    .gte("ends_at", new Date().toISOString())
    .order("starts_at")
    .limit(limit);
  if (error) throw new Error(`Could not load viewings: ${error.message}`);
  return (data as unknown as ViewingRow[]).map(toSummary);
}

/**
 * Viewings the user may see that overlap [from, to), optionally for one agent
 * (the admin's agent filter; it narrows what RLS already allows, never widens it).
 */
export async function viewingsBetween(
  user: CurrentUser,
  from: Date,
  to: Date,
  agentId: string | null = null,
): Promise<ViewingSummary[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("viewings")
    .select(viewingColumns(user))
    .lt("starts_at", to.toISOString())
    .gt("ends_at", from.toISOString());
  if (agentId) query = query.eq("agent_id", agentId);
  const { data, error } = await query.order("starts_at").order("id").limit(1000);
  if (error) throw new Error(`Could not load viewings: ${error.message}`);
  return (data as unknown as ViewingRow[]).map(toSummary);
}

export interface ViewingDetail extends ViewingSummary {
  propertyId: string;
  applicantEmail: string | null;
  applicantPhone: string | null;
  /** When the applicant confirmed through their link; null if not (yet) confirmed. */
  confirmedAt: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One viewing with the applicant's contact details, for admins and agents.
 * Null if it does not exist or RLS hides it (another agency, or another
 * agent's viewing): the same answer, so nothing leaks about other diaries.
 */
export async function viewingById(id: string): Promise<ViewingDetail | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("viewings")
    .select(
      "id, starts_at, ends_at, status, applicant_confirmed_at, agent_id, property_id, property:properties(address_line, postcode), agent:profiles(full_name), applicant:applicants(full_name, email, phone)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the viewing: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as ViewingRow & {
    property_id: string;
    applicant_confirmed_at: string | null;
    applicant: { full_name: string; email: string; phone: string | null } | null;
  };
  return {
    ...toSummary(row),
    propertyId: row.property_id,
    applicantEmail: row.applicant?.email ?? null,
    applicantPhone: row.applicant?.phone ?? null,
    confirmedAt: row.applicant_confirmed_at,
  };
}

export interface PropertyOption {
  id: string;
  label: string;
}

/** The agency's properties for the booking form (RLS: admins and agents see the agency's). */
export async function agencyProperties(): Promise<PropertyOption[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("properties").select("id, address_line, postcode").order("address_line");
  if (error) throw new Error(`Could not load properties: ${error.message}`);
  return data.map((row) => ({ id: row.id as string, label: `${row.address_line}, ${row.postcode}` }));
}

/** The agents the user can see, by name (for an admin: every agent in the agency). */
export async function visibleAgents(): Promise<AgentOption[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("profiles").select("id, full_name").eq("role", "agent").order("full_name");
  if (error) throw new Error(`Could not load agents: ${error.message}`);
  return data.map((row) => ({ id: row.id as string, fullName: row.full_name as string }));
}
