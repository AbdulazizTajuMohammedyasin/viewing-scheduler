"use client";

import { useRouter } from "next/navigation";
import { markNavigationStarted } from "@/components/live-refresh";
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
        onChange={(event) => {
          markNavigationStarted(); // live refreshes wait until the new page is shown
          router.push(calendarHref({ view, date, agentId: event.target.value || null }, today));
        }}
        className="h-10 max-w-48 rounded-lg border border-input bg-card px-3 text-base shadow-soft outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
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
