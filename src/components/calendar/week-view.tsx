import Link from "next/link";
import { Plus } from "lucide-react";
import { ViewingCard } from "@/components/calendar/viewing-card";
import { calendarHref, cellKey, isFutureSlot, newViewingHref } from "@/lib/calendar/calendar";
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
  tones: Record<string, string>;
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

function WeekGrid({ dates, slots, cells, today, agentId, showAgent, tones }: WeekProps) {
  return (
    <table className="w-full table-fixed border-collapse text-xs">
      <caption className="sr-only">
        Viewings from {formatDateKey(dates[0], "long")} to {formatDateKey(dates[6], "long")}, UK time
      </caption>
      <thead>
        <tr>
          <th scope="col" className="w-12">
            <span className="sr-only">Time</span>
          </th>
          {dates.map((date) => (
            <th
              key={date}
              scope="col"
              aria-current={date === today ? "date" : undefined}
              className={cn("border-b px-1 py-2 text-sm font-medium", date === today && "text-primary")}
            >
              <Link href={dayLink(date, today, agentId)} prefetch={false} className="hover:underline">
                {formatDateKey(date)}
              </Link>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {slots.map((slot) => (
          <tr key={slot}>
            <th scope="row" className="pr-1 text-right align-top font-normal text-muted-foreground tabular-nums">
              {slot}
            </th>
            {dates.map((date) => (
              <td
                key={date}
                data-slot={slot}
                className={cn("group h-10 border p-0.5 align-top", date === today && "bg-muted/40")}
              >
                <div className="flex flex-col gap-0.5">
                  {(cells.get(cellKey(date, slot)) ?? []).map((v) => (
                    <ViewingCard key={v.id} viewing={v} showAgent={showAgent} compact tone={tones[v.agentId]} />
                  ))}
                  {isFutureSlot(date, slot) && (
                    // Shown on hover or keyboard focus, so the grid stays readable.
                    <Link
                      href={newViewingHref({ date, time: slot, agentId })}
                      prefetch={false}
                      aria-label={`Book a viewing at ${slot} on ${formatDateKey(date, "long")}`}
                      className="flex h-5 items-center justify-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"
                    >
                      <Plus className="size-3.5" />
                    </Link>
                  )}
                </div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function WeekList({ dates, viewings, today, agentId, showAgent, tones }: WeekProps) {
  return (
    <div className="flex flex-col gap-4">
      {dates.map((date) => {
        const items = viewings.filter((v) => ukDateKey(v.startsAt) === date);
        return (
          <section key={date} aria-label={formatDateKey(date, "long")}>
            <h3 className={cn("mb-1.5 text-sm font-semibold", date === today ? "text-primary" : "text-muted-foreground")}>
              <Link href={dayLink(date, today, agentId)} prefetch={false} className="hover:underline">
                {formatDateKey(date)}
              </Link>
              {date === today && " · Today"}
            </h3>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No viewings.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {items.map((v) => (
                  <ViewingCard key={v.id} viewing={v} showAgent={showAgent} tone={tones[v.agentId]} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
