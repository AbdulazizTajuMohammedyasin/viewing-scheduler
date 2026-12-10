/** One option from suggest_viewings, as the booking form shows it. */
export interface Suggestion {
  agentId: string;
  agentName: string;
  startsAt: string;
  /** Minutes from the agent's previous viewing that day; null if this would be the first. */
  travelBefore: number | null;
  /** Minutes on to the agent's next viewing that day; null if this would be the last. */
  travelAfter: number | null;
  /** Travel this viewing adds to the agent's day (the ranking key). */
  extraTravel: number;
}

function leg(minutes: number, which: "previous" | "next"): string {
  if (minutes === 0) return `same address as the ${which} viewing`;
  return which === "previous" ? `${minutes} min from the previous viewing` : `${minutes} min to the next viewing`;
}

/** e.g. "15 min from the previous viewing · adds 15 min of travel". */
export function travelNote(s: Suggestion): string {
  const legs: string[] = [];
  if (s.travelBefore !== null) legs.push(leg(s.travelBefore, "previous"));
  if (s.travelAfter !== null) legs.push(leg(s.travelAfter, "next"));
  if (legs.length === 0) return "No other viewings that day";
  const note = `${legs.join(", ")} · ${s.extraTravel === 0 ? "no extra travel" : `adds ${s.extraTravel} min of travel`}`;
  return note.charAt(0).toUpperCase() + note.slice(1);
}
