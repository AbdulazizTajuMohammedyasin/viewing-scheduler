import type { ViewingSummary } from "@/lib/data/viewings";
import { formatUkDate, formatUkTime } from "@/lib/time/uk-time";

/** Read-only list of viewings grouped by UK date. */
export function ViewingList({ viewings, emptyText }: { viewings: ViewingSummary[]; emptyText: string }) {
  if (viewings.length === 0) {
    return <p className="rounded-lg border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }

  const days = new Map<string, ViewingSummary[]>();
  for (const viewing of viewings) {
    const day = formatUkDate(viewing.startsAt);
    days.set(day, [...(days.get(day) ?? []), viewing]);
  }

  return (
    <div className="flex flex-col gap-6">
      {[...days].map(([day, items]) => (
        <section key={day}>
          <h2 className="mb-2 border-b pb-1.5 text-sm">{day}</h2>
          <ul className="flex flex-col gap-2">
            {items.map((v) => (
              <li
                key={v.id}
                className={`rounded-[5px] border bg-card px-3 py-2.5 ${v.status === "cancelled" ? "border-dashed bg-transparent text-muted-foreground" : ""}`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted-foreground">
                    {formatUkTime(v.startsAt)}–{formatUkTime(v.endsAt)}
                  </span>
                  {v.status === "cancelled" && (
                    <span className="text-xs text-destructive">Cancelled</span>
                  )}
                </div>
                <p className="text-sm">
                  {v.propertyAddress}, {v.propertyPostcode}
                </p>
                <p className="text-sm text-muted-foreground">
                  {v.agentName}
                  {v.applicantName && <> · {v.applicantName}</>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
