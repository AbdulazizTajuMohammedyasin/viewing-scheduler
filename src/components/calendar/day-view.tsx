import { ViewingCard } from "@/components/calendar/viewing-card";
import { cellKey } from "@/lib/calendar/calendar";
import type { ViewingSummary } from "@/lib/data/viewings";
import { formatDateKey, type DateKey } from "@/lib/time/uk-time";

/** One day as half-hour rows (UK time), with the viewings starting in each. */
export function DayView({
  date,
  slots,
  cells,
  showAgent,
  tones,
}: {
  date: DateKey;
  slots: string[];
  cells: Map<string, ViewingSummary[]>;
  showAgent: boolean;
  tones: Record<string, string>;
}) {
  const count = slots.reduce((n, slot) => n + (cells.get(cellKey(date, slot))?.length ?? 0), 0);

  return (
    <section aria-label={`Viewings on ${formatDateKey(date, "long")}`} className="flex flex-col gap-2">
      {count === 0 && <p className="text-sm text-muted-foreground">No viewings on this day.</p>}
      <ol className="divide-y rounded-lg border">
        {slots.map((slot) => {
          const items = cells.get(cellKey(date, slot)) ?? [];
          return (
            <li key={slot} data-slot={slot} className="grid min-h-10 grid-cols-[3rem_minmax(0,1fr)] gap-2 px-2 py-1.5">
              <span className="pt-0.5 text-xs text-muted-foreground tabular-nums">{slot}</span>
              <div className="flex flex-col gap-1.5">
                {items.map((v) => (
                  <ViewingCard key={v.id} viewing={v} showAgent={showAgent} tone={tones[v.agentId]} />
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
