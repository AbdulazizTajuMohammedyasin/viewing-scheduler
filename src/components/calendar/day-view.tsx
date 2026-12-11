import Link from "next/link";
import { Plus } from "lucide-react";
import { ViewingCard } from "@/components/calendar/viewing-card";
import { cellKey, isCurrentSlot, isFutureSlot, newViewingHref } from "@/lib/calendar/calendar";
import type { ViewingSummary } from "@/lib/data/viewings";
import { formatDateKey, type DateKey } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

/**
 * One day as half-hour rows (UK time), with the viewings starting in each and,
 * for future rows, a link that opens the booking form for that time.
 */
export function DayView({
  date,
  slots,
  cells,
  showAgent,
  marks,
  agentId,
}: {
  date: DateKey;
  slots: string[];
  cells: Map<string, ViewingSummary[]>;
  showAgent: boolean;
  /** Style of each agent's initials square (admin, all agents). */
  marks: Record<string, string>;
  /** The agent filter, passed on to the booking form. */
  agentId: string | null;
}) {
  const count = slots.reduce((n, slot) => n + (cells.get(cellKey(date, slot))?.length ?? 0), 0);
  const longDate = formatDateKey(date, "long");

  return (
    <section aria-label={`Viewings on ${longDate}`} className="flex flex-col gap-2">
      {count === 0 && <p className="text-sm text-muted-foreground">No viewings on this day.</p>}
      <ol className="divide-y overflow-hidden rounded-lg border bg-card">
        {slots.map((slot) => {
          const items = cells.get(cellKey(date, slot)) ?? [];
          const now = isCurrentSlot(date, slot);
          return (
            <li
              key={slot}
              data-slot={slot}
              className={cn(
                "grid min-h-12 grid-cols-[3.5rem_minmax(0,1fr)_2.75rem] items-start gap-2 py-1.5 pr-1.5 pl-3",
                now && "bg-mark/[0.12]",
              )}
            >
              <span
                className={cn(
                  "justify-self-start pt-2 text-xs",
                  now ? "rounded-[3px] bg-mark px-1 text-mark-foreground" : "text-muted-foreground",
                  items.length > 0 && !now && "text-foreground",
                )}
              >
                {slot}
              </span>
              <div className="flex flex-col gap-1.5">
                {items.map((v) => (
                  <ViewingCard key={v.id} viewing={v} showAgent={showAgent} mark={marks[v.agentId]} />
                ))}
              </div>
              {isFutureSlot(date, slot) && (
                <Link
                  href={newViewingHref({ date, time: slot, agentId })}
                  prefetch={false}
                  aria-label={`Book a viewing at ${slot} on ${longDate}`}
                  className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Plus className="size-4" />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
