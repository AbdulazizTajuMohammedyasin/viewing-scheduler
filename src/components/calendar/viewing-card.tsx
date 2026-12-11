import Link from "next/link";
import { viewingHref } from "@/lib/calendar/calendar";
import type { ViewingSummary } from "@/lib/data/viewings";
import { formatUkTime } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

/**
 * Three styles for the small initials square that tells agents apart in the
 * admin's calendar (black, outlined, light), repeated if there are more agents.
 * It is a visual aid only: the agent's name is in the card's description.
 */
const MARK_STYLES = [
  "bg-foreground text-background",
  "border border-foreground text-foreground",
  "bg-muted text-foreground",
];

export function agentMarks(agentIds: readonly string[]): Record<string, string> {
  return Object.fromEntries(agentIds.map((id, i) => [id, MARK_STYLES[i % MARK_STYLES.length]]));
}

/** "Tom Fletcher" → "TF". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** The agent's initials in a small square; hidden from screen readers, which read the full name. */
export function AgentMark({ name, style, size = "sm" }: { name: string; style?: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[4px] leading-none tracking-wide",
        size === "sm" ? "size-5 text-[10px]" : "size-6 text-[11px]",
        style ?? MARK_STYLES[0],
      )}
    >
      {initials(name)}
    </span>
  );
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
 * phone lists. `showAgent` is off in an agent's own diary; when it is on,
 * `mark` is the style of the agent's initials square.
 */
export function ViewingCard({
  viewing: v,
  showAgent,
  compact = false,
  mark,
}: {
  viewing: ViewingSummary;
  showAgent: boolean;
  compact?: boolean;
  mark?: string;
}) {
  const cancelled = v.status === "cancelled";
  const people = [showAgent && v.agentName, v.applicantName].filter(Boolean).join(" · ");
  const description = describe(v);

  return (
    <article
      aria-label={description}
      title={description}
      data-status={v.status}
      data-viewing-id={v.id}
      className={cn(
        "relative rounded-[5px] border bg-card transition-colors hover:border-foreground/40",
        compact ? "px-1.5 py-1 text-xs leading-snug" : "px-3 py-2 text-sm",
        cancelled && "border-dashed bg-transparent text-muted-foreground",
      )}
    >
      {/* The whole card opens the viewing; the link's name is the full description.
          Not prefetched: like the "book at this time" links in the day and week views, there
          is one per viewing or slot, and Next.js would fetch each page in advance, again on
          every live refresh. With several open calendars that kept the server busy enough
          for clicks on Previous/Next to take seconds. The toolbar links keep prefetching. */}
      <Link
        href={viewingHref(v.id)}
        prefetch={false}
        aria-label={`Open viewing: ${description}`}
        className="absolute inset-0 rounded-[5px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {compact ? (
        <div className="flex items-start gap-1.5">
          {showAgent && <AgentMark name={v.agentName} style={mark} />}
          <div className="min-w-0">
            <p className={cn("truncate", cancelled && "line-through")}>{v.propertyAddress}</p>
            {v.applicantName && <p className="truncate text-muted-foreground">{v.applicantName}</p>}
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2.5">
          {showAgent && <AgentMark name={v.agentName} style={mark} size="md" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn("text-muted-foreground", cancelled && "line-through")}>
                {formatUkTime(v.startsAt)}–{formatUkTime(v.endsAt)}
              </span>
              {cancelled && <span className="text-xs text-destructive">Cancelled</span>}
            </div>
            <p className={cn("break-words text-foreground", cancelled && "text-muted-foreground line-through")}>
              {v.propertyAddress}, {v.propertyPostcode}
            </p>
            {people && <p className="text-muted-foreground">{people}</p>}
          </div>
        </div>
      )}
    </article>
  );
}
