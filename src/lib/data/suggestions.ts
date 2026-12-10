import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import type { Suggestion } from "@/lib/calendar/suggestions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { DateKey } from "@/lib/time/uk-time";

interface SuggestionRow {
  agent_id: string;
  agent_name: string;
  starts_at: string;
  travel_before_minutes: number | null;
  travel_after_minutes: number | null;
  extra_travel_minutes: number;
}

/**
 * The three best (agent, time) options for a viewing of the property on a UK
 * date, from the database function suggest_viewings. It decides which agents
 * the user may get options for (admin: all of the agency's; agent: only
 * themselves) and refuses another agency's property.
 */
export async function suggestViewings(
  propertyId: string,
  date: DateKey,
): Promise<{ suggestions: Suggestion[]; error: null } | { suggestions: null; error: PostgrestError }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("suggest_viewings", { p_property_id: propertyId, p_date: date });
  if (error) return { suggestions: null, error };
  return {
    error: null,
    suggestions: (data as SuggestionRow[]).map((row) => ({
      agentId: row.agent_id,
      agentName: row.agent_name,
      startsAt: row.starts_at,
      travelBefore: row.travel_before_minutes,
      travelAfter: row.travel_after_minutes,
      extraTravel: row.extra_travel_minutes,
    })),
  };
}
