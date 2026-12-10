import "server-only";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import type { DateKey } from "@/lib/time/uk-time";

/** What the applicant's page shows (the fields applicant_viewing returns). */
export interface ApplicantViewing {
  startsAt: string;
  endsAt: string;
  confirmedAt: string | null;
  applicantName: string;
  addressLine: string;
  city: string;
  postcode: string;
  agencyName: string;
  agentFirstName: string;
}

interface ApplicantViewingRow {
  starts_at: string;
  ends_at: string;
  confirmed_at: string | null;
  applicant_name: string;
  address_line: string;
  city: string;
  postcode: string;
  agency_name: string;
  agent_first_name: string;
}

// The database answers every bad link (unknown, edited, replaced, expired,
// cancelled, started) with this one code.
const INVALID_LINK = "PT404";

/** The viewing a link belongs to, or null if the link is not valid. */
export async function applicantViewing(token: string): Promise<ApplicantViewing | null> {
  const { data, error } = await createSupabaseAnonClient()
    .rpc("applicant_viewing", { p_token: token })
    .maybeSingle<ApplicantViewingRow>();
  if (error?.code === INVALID_LINK) return null;
  // Never log the token itself.
  if (error) throw new Error(`applicant_viewing failed: ${error.code} ${error.message}`);
  if (!data) return null;
  return {
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    confirmedAt: data.confirmed_at,
    applicantName: data.applicant_name,
    addressLine: data.address_line,
    city: data.city,
    postcode: data.postcode,
    agencyName: data.agency_name,
    agentFirstName: data.agent_first_name,
  };
}

/** Start times (ISO) the applicant can move to on a UK date, or null if the link is not valid. */
export async function applicantFreeTimes(token: string, date: DateKey): Promise<string[] | null> {
  const { data, error } = await createSupabaseAnonClient().rpc("applicant_free_times", {
    p_token: token,
    p_date: date,
  });
  if (error?.code === INVALID_LINK) return null;
  if (error) throw new Error(`applicant_free_times failed: ${error.code} ${error.message}`);
  return (data ?? []) as string[];
}
