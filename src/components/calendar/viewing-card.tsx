import type { ViewingSummary } from "@/lib/data/viewings";
import { formatUkTime } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

/** Left-border colours that tell agents apart in the admin's calendar (the name is always shown too). */
const AGENT_TONES = [
  "border-l-sky-500",
  "border-l-emerald-500",
  "border-l-amber-500",
  "border-l-violet-500",
  "border-l-rose-500",
  "border-l-teal-500",
];

export function agentTones(agentIds: readonly string[]): Record<string, string> {
  return Object.fromEntries(agentIds.map((id, i) => [id, AGENT_TONES[i % AGENT_TONES.length]]));
}

/** Everything about a viewing in one sentence, for screen readers and the hover tooltip. */
function describe(v: ViewingSummary): string {
  return [
    `${formatUkTime(v.startsAt)}–${formatUkTime(v.endsAt)}`,
    `${v.propertyAddress}, ${v.propertyPostcode}`,
    `agent ${v.agentName}`,
    v.applicantName && `applicant ${v.applicantName}`,
    v.status === "cancelled" && "cancelled",
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * One viewing. `compact` is the week grid cell; otherwise the day view and
 * phone lists. `showAgent` is off in an agent's own diary.
 */
export function ViewingCard({
  viewing: v,
  showAgent,
  compact = false,
  tone,
}: {
  viewing: ViewingSummary;
  showAgent: boolean;
  compact?: boolean;
  tone?: string;
}) {
  const cancelled = v.status === "cancelled";
  const people = [showAgent && v.agentName, v.applicantName].filter(Boolean).join(" · ");
  const description = describe(v);

  return (
    <article
      aria-label={description}
      title={description}
      data-status={v.status}
      className={cn(
        "rounded-md border border-l-4 bg-card",
        tone ?? "border-l-primary",
        compact ? "px-1.5 py-1 text-xs leading-tight" : "px-2.5 py-1.5 text-sm",
        cancelled && "border-dashed opacity-60",
      )}
    >
      {compact ? (
        <>
          <p className={cn("truncate font-medium", cancelled && "line-through")}>{v.propertyAddress}</p>
          {people && <p className="truncate text-muted-foreground">{people}</p>}
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className={cn("font-medium tabular-nums", cancelled && "line-through")}>
              {formatUkTime(v.startsAt)}–{formatUkTime(v.endsAt)}
            </span>
            {cancelled && <span className="text-xs font-medium text-destructive">Cancelled</span>}
          </div>
          <p className="break-words">
            {v.propertyAddress}, {v.propertyPostcode}
          </p>
          {people && <p className="text-muted-foreground">{people}</p>}
        </>
      )}
    </article>
  );
}
