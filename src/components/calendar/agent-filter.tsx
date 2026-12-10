"use client";

import { useRouter } from "next/navigation";
import { calendarHref, type CalendarView } from "@/lib/calendar/calendar";
import type { DateKey } from "@/lib/time/uk-time";

/**
 * Admin's agent filter. Choosing an agent only changes the URL; the server
 * then loads that agent's viewings (still limited to the admin's agency by RLS).
 */
export function AgentFilter({
  agents,
  selected,
  view,
  date,
  today,
}: {
  agents: { id: string; fullName: string }[];
  selected: string | null;
  view: CalendarView | null;
  date: DateKey;
  today: DateKey;
}) {
  const router = useRouter();

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Agent</span>
      <select
        value={selected ?? ""}
        onChange={(event) => router.push(calendarHref({ view, date, agentId: event.target.value || null }, today))}
        className="h-8 max-w-48 rounded-lg border bg-background px-2 text-base md:text-sm"
      >
        <option value="">All agents</option>
        {agents.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {agent.fullName}
          </option>
        ))}
      </select>
    </label>
  );
}
