import Link from "next/link";
import { viewingHref } from "@/lib/calendar/calendar";
import type { ViewingSummary } from "@/lib/data/viewings";
import { formatUkTime } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

/**
 * Soft tints that tell agents apart in the admin's calendar (fill, ink and a
 * dot), repeated if there are more agents. A visual aid only: the agent's name
 * is in each card's description and in the key above the calendar.
 */
const TONES = {
  "1": { card: "bg-agent-1 text-agent-1-ink", dot: "bg-agent-1-dot", mark: "bg-white/80 text-agent-1-ink ring-1 ring-agent-1-dot/40" },
  "2": { card: "bg-agent-2 text-agent-2-ink", dot: "bg-agent-2-dot", mark: "bg-white/80 text-agent-2-ink ring-1 ring-agent-2-dot/40" },
  "3": { card: "bg-agent-3 text-agent-3-ink", dot: "bg-agent-3-dot", mark: "bg-white/80 text-agent-3-ink ring-1 ring-agent-3-dot/40" },
  "4": { card: "bg-agent-4 text-agent-4-ink", dot: "bg-agent-4-dot", mark: "bg-white/80 text-agent-4-ink ring-1 ring-agent-4-dot/40" },
  "5": { card: "bg-agent-5 text-agent-5-ink", dot: "bg-agent-5-dot", mark: "bg-white/80 text-agent-5-ink ring-1 ring-agent-5-dot/40" },
} as const;
type Tone = keyof typeof TONES;
const TONE_KEYS = Object.keys(TONES) as Tone[];

function tone(mark: string | undefined) {
  return TONES[(mark as Tone) in TONES ? (mark as Tone) : "1"];
}

/** Each agent's tint, by position in the list ("1" … "5"). */
export function agentMarks(agentIds: readonly string[]): Record<string, string> {
  return Object.fromEntries(agentIds.map((id, i) => [id, TONE_KEYS[i % TONE_KEYS.length]]));
}

/** "Tom Fletcher" → "TF". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** The agent's initials on their tint; hidden from screen readers, which read the full name. */
export function AgentMark({ name, style, size = "sm" }: { name: string; style?: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold leading-none tracking-tight",
        size === "sm" ? "size-5 text-[9px]" : "size-7 text-[10.5px]",
        tone(style).mark,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** A small dot in the agent's colour, for keys and lists. */
export function AgentDot({ style }: { style?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-2 shrink-0 rounded-full", tone(style).dot)} />;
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
  const tint = tone(showAgent ? mark : "1");

  return (
    <article
      aria-label={description}
      title={description}
      data-status={v.status}
      data-viewing-id={v.id}
      className={cn(
        "relative rounded-md transition-[box-shadow,translate] duration-150 hover:-translate-y-px hover:shadow-lift motion-reduce:hover:translate-y-0",
        compact ? "px-2 py-1.5 text-xs leading-snug" : "px-3 py-2.5 text-sm",
        cancelled ? "border border-dashed bg-transparent text-muted-foreground" : [tint.card, "ring-1 ring-black/[0.06] ring-inset"],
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
        className="absolute inset-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {compact ? (
        <div className="min-w-0">
          <p className={cn("truncate font-medium", cancelled && "line-through")}>{v.propertyAddress}</p>
          {v.applicantName && <p className="truncate opacity-70">{v.applicantName}</p>}
        </div>
      ) : (
        <div className="flex items-start gap-3">
          {showAgent && <AgentMark name={v.agentName} style={mark} size="md" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn("text-xs font-semibold opacity-75", cancelled && "line-through")}>
                {formatUkTime(v.startsAt)}–{formatUkTime(v.endsAt)}
              </span>
              {cancelled && <span className="text-xs font-medium text-destructive">Cancelled</span>}
            </div>
            <p className={cn("font-medium break-words", cancelled && "text-muted-foreground line-through")}>
              {v.propertyAddress}, {v.propertyPostcode}
            </p>
            {people && <p className="opacity-70">{people}</p>}
          </div>
        </div>
      )}
    </article>
  );
}
