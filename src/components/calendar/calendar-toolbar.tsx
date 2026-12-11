import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { AgentFilter } from "@/components/calendar/agent-filter";
import { buttonVariants } from "@/components/ui/button";
import { calendarHref, newViewingHref, stepDate, weekDates, type CalendarView } from "@/lib/calendar/calendar";
import type { AgentOption } from "@/lib/data/viewings";
import { clockChangeBetween, formatDateKey, type DateKey } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

/**
 * Date navigation, the day/week switch, the admin's agent filter and a note
 * when the clocks change in the shown dates. Every control is a link to a
 * calendar URL, so it works before the page's JavaScript has loaded.
 */
export function CalendarToolbar({
  view,
  date,
  today,
  agentId,
  agents,
  /** The view in the URL (null when the screen size picked it); the agent filter keeps it. */
  urlView,
}: {
  view: CalendarView;
  date: DateKey;
  today: DateKey;
  agentId: string | null;
  agents: AgentOption[];
  urlView: CalendarView | null;
}) {
  const href = (next: Partial<{ view: CalendarView; date: DateKey }>) =>
    calendarHref({ view: next.view ?? view, date: next.date ?? date, agentId }, today);

  const days = weekDates(date);
  const title =
    view === "day"
      ? formatDateKey(date, "long")
      : `${formatDateKey(days[0], "dayMonth")} – ${formatDateKey(days[6], "dayMonthYear")}`;
  const unit = view === "day" ? "day" : "week";
  const change = view === "day" ? clockChangeBetween(date, 1) : clockChangeBetween(days[0], 7);

  const navButton = buttonVariants({ variant: "outline", size: "icon" });
  const toggle = (target: CalendarView, label: string) => (
    <Link
      href={href({ view: target })}
      aria-current={view === target ? "page" : undefined}
      className={cn(
        "flex items-center px-3.5 text-sm",
        view === target ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Change dates" className="flex items-center gap-1">
          <Link href={href({ date: stepDate(date, view, -1) })} aria-label={`Previous ${unit}`} className={navButton}>
            <ChevronLeft />
          </Link>
          <Link href={href({ date: today })} className={buttonVariants({ variant: "outline" })}>
            Today
          </Link>
          <Link href={href({ date: stepDate(date, view, 1) })} aria-label={`Next ${unit}`} className={navButton}>
            <ChevronRight />
          </Link>
        </nav>
        <h2 className="text-lg tracking-tight">{title}</h2>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          <div role="group" aria-label="Calendar view" className="flex h-10 overflow-hidden rounded-md border border-input bg-card">
            {toggle("day", "Day")}
            {toggle("week", "Week")}
          </div>
          {agents.length > 0 && (
            <AgentFilter agents={agents} selected={agentId} view={urlView} date={date} today={today} />
          )}
          <Link href={newViewingHref({ date, agentId })} className={buttonVariants()}>
            <Plus />
            New viewing
          </Link>
        </div>
      </div>
      {change && (
        <p role="note" className="rounded-md border bg-card px-3 py-2 text-sm">
          The clocks go {change.direction} one hour on {formatDateKey(change.date)}. Times shown are UK time on each day.
        </p>
      )}
    </div>
  );
}
