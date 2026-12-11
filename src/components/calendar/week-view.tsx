import Link from "next/link";
import { Plus } from "lucide-react";
import { ViewingCard } from "@/components/calendar/viewing-card";
import { calendarHref, cellKey, isCurrentSlot, isFutureSlot, newViewingHref } from "@/lib/calendar/calendar";
import type { ViewingSummary } from "@/lib/data/viewings";
import { formatDateKey, ukDateKey, type DateKey } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

interface WeekProps {
  dates: DateKey[];
  slots: string[];
  cells: Map<string, ViewingSummary[]>;
  viewings: ViewingSummary[];
  today: DateKey;
  agentId: string | null;
  showAgent: boolean;
  /** Style of each agent's initials square (admin, all agents). */
  marks: Record<string, string>;
}

/**
 * Monday to Sunday. Wide screens get a grid of half-hour rows by day columns;
 * narrow screens get the seven days as a list, since seven columns do not fit.
 */
export function WeekView(props: WeekProps) {
  return (
    <>
      <div className="hidden md:block">
        <WeekGrid {...props} />
      </div>
      <div className="md:hidden">
        <WeekList {...props} />
      </div>
    </>
  );
}

function dayLink(date: DateKey, today: DateKey, agentId: string | null) {
  return calendarHref({ view: "day", date, agentId }, today);
}

/** "Mon 7 Dec": the weekday quiet, the date strong, today on the highlighter. */
function DayLabel({ date, today }: { date: DateKey; today: DateKey }) {
  const [weekday, ...rest] = formatDateKey(date).split(" ");
  return (
    <>
      <span className="text-muted-foreground">{weekday}</span>{" "}
      <span
        className={cn(
          "rounded-md px-1.5 py-0.5 font-semibold",
          date === today ? "bg-mark text-mark-foreground" : "text-foreground",
        )}
      >
        {rest.join(" ")}
      </span>
    </>
  );
}

function WeekGrid({ dates, slots, cells, today, agentId, showAgent, marks }: WeekProps) {
  const hasToday = dates.includes(today);
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
      <table className="w-full table-fixed border-collapse text-xs">
        <caption className="sr-only">
          Viewings from {formatDateKey(dates[0], "long")} to {formatDateKey(dates[6], "long")}, UK time
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-16 border-b">
              <span className="sr-only">Time</span>
            </th>
            {dates.map((date) => (
              <th
                key={date}
                scope="col"
                aria-current={date === today ? "date" : undefined}
                className="border-b border-l px-2 py-2.5 text-left text-sm font-normal"
              >
                <Link
                  href={dayLink(date, today, agentId)}
                  prefetch={false}
                  className="group/day inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <DayLabel date={date} today={today} />
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot) => {
            const now = hasToday && isCurrentSlot(today, slot);
            return (
              <tr key={slot}>
                <th
                  scope="row"
                  className={cn(
                    "border-t px-2.5 pt-1.5 text-right align-top text-[11px] font-medium",
                    slot.endsWith(":30") ? "border-t-border/40 text-muted-foreground/60" : "text-muted-foreground",
                  )}
                >
                  <span className={cn(now && "rounded-[4px] bg-now px-1 py-0.5 text-white")}>{slot}</span>
                </th>
                {dates.map((date, i) => (
                  <td
                    key={date}
                    data-slot={slot}
                    className={cn(
                      "group h-12 border-t border-l p-1 align-top",
                      slot.endsWith(":30") && "border-t-border/40",
                      i >= 5 && "bg-muted/35",
                      date === today && "bg-mark/[0.06]",
                      now && date === today && "shadow-[inset_0_2px_0_var(--now)]",
                    )}
                  >
                    <div className="flex flex-col gap-1">
                      {(cells.get(cellKey(date, slot)) ?? []).map((v) => (
                        <ViewingCard key={v.id} viewing={v} showAgent={showAgent} compact mark={marks[v.agentId]} />
                      ))}
                      {isFutureSlot(date, slot) && (
                        // Shown on hover or keyboard focus, so the grid stays readable.
                        <Link
                          href={newViewingHref({ date, time: slot, agentId })}
                          prefetch={false}
                          aria-label={`Book a viewing at ${slot} on ${formatDateKey(date, "long")}`}
                          className="flex h-6 items-center justify-center rounded-md border border-dashed border-transparent text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:border-input hover:bg-card hover:text-foreground focus-visible:opacity-100"
                        >
                          <Plus className="size-3.5" />
                        </Link>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function WeekList({ dates, viewings, today, agentId, showAgent, marks }: WeekProps) {
  return (
    <div className="flex flex-col gap-5">
      {dates.map((date) => {
        const items = viewings.filter((v) => ukDateKey(v.startsAt) === date);
        return (
          <section key={date} aria-label={formatDateKey(date, "long")}>
            <h3 className="mb-2 flex items-center gap-2 text-sm">
              <Link
                href={dayLink(date, today, agentId)}
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-md py-0.5 hover:underline"
              >
                <DayLabel date={date} today={today} />
              </Link>
              {date === today && <span className="text-muted-foreground">Today</span>}
            </h3>
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">No viewings.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {items.map((v) => (
                  <ViewingCard key={v.id} viewing={v} showAgent={showAgent} mark={marks[v.agentId]} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
