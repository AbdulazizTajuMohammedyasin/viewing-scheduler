import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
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
        "flex items-center rounded-md px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        view === target ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Change dates" className="flex items-center gap-1.5">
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
        <h2 className="text-xl sm:text-[1.375rem]">{title}</h2>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          <div role="group" aria-label="Calendar view" className="flex h-10 gap-0.5 rounded-lg bg-muted p-1">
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
        <p role="note" className="flex items-center gap-2 rounded-lg border border-mark bg-mark/25 px-3.5 py-2.5 text-sm">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          The clocks go {change.direction} one hour on {formatDateKey(change.date)}. Times shown are UK time on each day.
        </p>
      )}
    </div>
  );
}
