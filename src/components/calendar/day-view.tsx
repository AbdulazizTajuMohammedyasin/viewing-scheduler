import Link from "next/link";
import { Plus } from "lucide-react";
import { ViewingCard } from "@/components/calendar/viewing-card";
import { cellKey, isFutureSlot, newViewingHref } from "@/lib/calendar/calendar";
import type { ViewingSummary } from "@/lib/data/viewings";
import { formatDateKey, type DateKey } from "@/lib/time/uk-time";

/**
 * One day as half-hour rows (UK time), with the viewings starting in each and,
 * for future rows, a link that opens the booking form for that time.
 */
export function DayView({
  date,
  slots,
  cells,
  showAgent,
  tones,
  agentId,
}: {
  date: DateKey;
  slots: string[];
  cells: Map<string, ViewingSummary[]>;
  showAgent: boolean;
  tones: Record<string, string>;
  /** The agent filter, passed on to the booking form. */
  agentId: string | null;
}) {
  const count = slots.reduce((n, slot) => n + (cells.get(cellKey(date, slot))?.length ?? 0), 0);
  const longDate = formatDateKey(date, "long");

  return (
    <section aria-label={`Viewings on ${longDate}`} className="flex flex-col gap-2">
      {count === 0 && <p className="text-sm text-muted-foreground">No viewings on this day.</p>}
      <ol className="divide-y rounded-lg border">
        {slots.map((slot) => {
          const items = cells.get(cellKey(date, slot)) ?? [];
          return (
            <li
              key={slot}
              data-slot={slot}
              className="grid min-h-11 grid-cols-[3rem_minmax(0,1fr)_2.75rem] items-start gap-2 px-2 py-1.5"
            >
              <span className="pt-1 text-xs text-muted-foreground tabular-nums">{slot}</span>
              <div className="flex flex-col gap-1.5">
                {items.map((v) => (
                  <ViewingCard key={v.id} viewing={v} showAgent={showAgent} tone={tones[v.agentId]} />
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
