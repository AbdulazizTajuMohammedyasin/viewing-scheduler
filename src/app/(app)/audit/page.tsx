import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, Lock, Mail, Plus, X, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/current-user";
import { viewingHref } from "@/lib/calendar/calendar";
import { recentAuditEntries, type AuditAction, type AuditEntry } from "@/lib/data/audit";
import { addDays, formatDateKey, formatUkTime, ukDateKey, ukToday, type DateKey } from "@/lib/time/uk-time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit log · Viewing Scheduler" };

const LIMIT = 200;

/** How each action reads in a sentence, its count label, icon and colours. */
const ACTIONS: Record<AuditAction, { verb: string; label: string; icon: LucideIcon; tone: string }> = {
  booked: { verb: "booked", label: "Booked", icon: Plus, tone: "bg-emerald-50 text-emerald-700" },
  moved: { verb: "moved", label: "Moved", icon: ArrowRight, tone: "bg-blue-50 text-blue-700" },
  cancelled: { verb: "cancelled", label: "Cancelled", icon: X, tone: "bg-red-50 text-red-700" },
  confirmed: { verb: "confirmed attendance at", label: "Confirmed", icon: Check, tone: "bg-agent-1 text-agent-1-ink" },
  link_sent: { verb: "sent the applicant link for", label: "Links sent", icon: Mail, tone: "bg-muted text-foreground/70" },
};
const ACTION_ORDER: AuditAction[] = ["booked", "moved", "cancelled", "confirmed", "link_sent"];

const ACTOR_NOTE = { staff: null, applicant: "applicant, via their link", system: "directly in the database" } as const;

/** "Tue 22 Dec 10:00" */
function when(startsAt: string): string {
  return `${formatDateKey(ukDateKey(startsAt))} ${formatUkTime(startsAt)}`;
}

function Chip({ children, old = false }: { children: ReactNode; old?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-[0.8125rem]",
        old ? "border-dashed text-muted-foreground line-through" : "bg-background text-foreground",
      )}
    >
      {children}
    </span>
  );
}

/** A from → to pair for a move; screen readers hear "from … to …". */
function Change({ from, to }: { from: string; to: string }) {
  return (
    <>
      <Chip old>
        <span className="sr-only">from </span>
        {from}
      </Chip>
      <ArrowRight aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
      <Chip>
        <span className="sr-only">to </span>
        {to}
      </Chip>
    </>
  );
}

/** The viewing's time and agent after the change; for a move, what changed. */
function Details({ entry }: { entry: AuditEntry }) {
  const { before, after } = entry;
  if (entry.action === "moved" && before && after) {
    return (
      <>
        {before.starts_at !== after.starts_at ? (
          <Change from={when(before.starts_at)} to={when(after.starts_at)} />
        ) : (
          <Chip>{when(after.starts_at)}</Chip>
        )}
        {before.agent !== after.agent ? (
          <Change from={before.agent ?? "no agent"} to={after.agent ?? "no agent"} />
        ) : (
          after.agent && <span>{after.agent}</span>
        )}
      </>
    );
  }
  const state = entry.action === "cancelled" ? before : after;
  if (!state) return null;
  return (
    <Chip old={entry.action === "cancelled"}>
      {when(state.starts_at)}
      {state.agent && `, ${state.agent}`}
    </Chip>
  );
}

function dayHeading(date: DateKey, today: DateKey): { title: string; sub: string | null } {
  const long = formatDateKey(date, "long");
  if (date === today) return { title: "Today", sub: long };
  if (date === addDays(today, -1)) return { title: "Yesterday", sub: long };
  return { title: long, sub: null };
}

/**
 * Who changed which viewing, how and when, for agency admins. The database
 * writes these entries itself on every change and returns only the admin's
 * own agency; agents and landlords are sent back to their own page. The page
 * groups the entries by UK day and counts them by action; it filters nothing.
 */
export default async function AuditPage() {
  await requireUser(["admin"]);
  const entries = await recentAuditEntries(LIMIT);
  const today = ukToday();

  const days: { date: DateKey; entries: AuditEntry[] }[] = [];
  for (const entry of entries) {
    const date = ukDateKey(entry.occurredAt);
    const last = days.at(-1);
    if (last?.date === date) last.entries.push(entry);
    else days.push({ date, entries: [entry] });
  }
  const counts = Object.fromEntries(ACTION_ORDER.map((a) => [a, entries.filter((e) => e.action === a).length]));
  // Only the first entries take part in the entrance; the rest are below the fold.
  const position = new Map(entries.map((e, i) => [e.id, i]));

  return (
    <div className="flex flex-col gap-6">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-[2.5rem] sm:leading-tight">Audit log</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Every change to a viewing in your agency, newest first. Times are UK time.
            {entries.length === LIMIT && ` Showing the ${LIMIT} most recent.`}
          </p>
        </div>
        <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-soft">
          <Lock aria-hidden="true" className="size-3.5" />
          Entries cannot be changed or deleted.
        </p>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card/60 px-4 py-6 text-sm text-muted-foreground">
          Nothing has been changed yet. Bookings, moves, cancellations and applicant replies will appear here.
        </p>
      ) : (
        <>
          <ul
            aria-label="Changes by type"
            className="rise grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
            style={{ "--i": 1 } as CSSProperties}
          >
            {ACTION_ORDER.map((action) => {
              const { label, icon: Icon, tone } = ACTIONS[action];
              return (
                <li key={action} className="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-3 shadow-soft">
                  <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", tone)}>
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span>
                    <span className="block font-heading text-[1.375rem] leading-none">{counts[action]}</span>
                    <span className="text-xs text-muted-foreground">{label}</span>
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="overflow-clip rounded-2xl border bg-card shadow-soft">
            {days.map((day, d) => {
              const { title, sub } = dayHeading(day.date, today);
              return (
                <section key={day.date} aria-label={formatDateKey(day.date, "long")}>
                  <h2
                    className={cn(
                      "sticky top-15 z-10 flex items-baseline gap-2.5 border-b bg-card/95 px-4 py-3 text-base backdrop-blur sm:px-6 md:top-0",
                      d > 0 && "border-t",
                    )}
                  >
                    {title}
                    {sub && <span className="font-sans text-xs text-muted-foreground">{sub}</span>}
                  </h2>
                  <ol>
                    {day.entries.map((entry, i) => {
                      const { verb, icon: Icon, tone } = ACTIONS[entry.action];
                      const n = position.get(entry.id) ?? 0;
                      const last = i === day.entries.length - 1;
                      return (
                        <li
                          key={entry.id}
                          data-action={entry.action}
                          className={cn(
                            "relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3.5 px-4 py-3.5 transition-colors hover:bg-muted/30 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:px-6",
                            i > 0 && "border-t border-border/60",
                            n < 12 && "rise",
                          )}
                          style={n < 12 ? ({ "--i": n + 2 } as CSSProperties) : undefined}
                        >
                          {/* The day's timeline: a line through the action icons. */}
                          {day.entries.length > 1 && (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "absolute left-[2.0625rem] w-0.5 bg-border sm:left-[2.5625rem]",
                                i === 0 ? "top-7" : "top-0",
                                last ? "h-7" : "bottom-0",
                              )}
                            />
                          )}
                          <span
                            aria-hidden="true"
                            className={cn("relative flex size-9 items-center justify-center rounded-[10px] ring-3 ring-card", tone)}
                          >
                            <Icon className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                              <span className="font-semibold">{entry.actorName}</span>
                              {ACTOR_NOTE[entry.actorType] && (
                                <span className="rounded-full bg-muted px-2 py-px text-xs text-muted-foreground">
                                  {ACTOR_NOTE[entry.actorType]}
                                </span>
                              )}
                              <span className="text-muted-foreground">{verb}</span>
                              <Link
                                href={viewingHref(entry.viewingId)}
                                prefetch={false}
                                className="font-medium underline decoration-foreground/20 underline-offset-4 transition-colors hover:decoration-foreground"
                              >
                                {entry.property ?? "a viewing"}
                              </Link>
                            </p>
                            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                              <Details entry={entry} />
                            </p>
                          </div>
                          <time
                            dateTime={entry.occurredAt}
                            className="col-start-2 mt-1 text-xs text-muted-foreground sm:col-start-3 sm:row-start-1 sm:mt-0.5"
                          >
                            {formatUkTime(entry.occurredAt)}
                          </time>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
