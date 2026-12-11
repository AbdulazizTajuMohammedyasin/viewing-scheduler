import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/current-user";
import { viewingHref } from "@/lib/calendar/calendar";
import { recentAuditEntries, type AuditAction, type AuditEntry } from "@/lib/data/audit";
import { formatDateKey, formatUkTime, ukDateKey } from "@/lib/time/uk-time";

export const metadata: Metadata = { title: "Audit log · Viewing Scheduler" };

const LIMIT = 200;

const ACTION_LABEL: Record<AuditAction, string> = {
  booked: "Booked",
  moved: "Moved",
  cancelled: "Cancelled",
  confirmed: "Confirmed attendance",
  link_sent: "Sent applicant link",
};

const ACTOR_NOTE = { staff: null, applicant: "applicant, via their link", system: "directly in the database" } as const;

/** "Tue 22 Dec 10:00, Tom Fletcher" */
function describeState(state: { starts_at: string; agent: string | null } | null): string {
  if (!state) return "";
  const when = `${formatDateKey(ukDateKey(state.starts_at))} ${formatUkTime(state.starts_at)}`;
  return state.agent ? `${when}, ${state.agent}` : when;
}

function What({ entry }: { entry: AuditEntry }) {
  if (entry.action === "moved") {
    return (
      <>
        from {describeState(entry.before)} <span aria-hidden>→</span>
        <span className="sr-only">to</span> {describeState(entry.after)}
      </>
    );
  }
  return <>{describeState(entry.action === "cancelled" ? entry.before : entry.after)}</>;
}

/**
 * Who changed which viewing, how and when, for agency admins. The database
 * writes these entries itself on every change and returns only the admin's
 * own agency; agents and landlords are sent back to their own page.
 */
export default async function AuditPage() {
  await requireUser(["admin"]);
  const entries = await recentAuditEntries(LIMIT);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-3xl tracking-tight sm:text-4xl">Audit log</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">
          Every change to a viewing in your agency, newest first. Times are UK time. Entries cannot be changed or
          deleted.{entries.length === LIMIT && ` Showing the ${LIMIT} most recent.`}
        </p>
      </div>

      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing has been changed yet.</p>
      ) : (
        <ol className="flex flex-col divide-y rounded-lg border bg-card">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:gap-6 sm:px-5" data-action={entry.action}>
              <time dateTime={entry.occurredAt} className="shrink-0 text-muted-foreground sm:w-32">
                {formatDateKey(ukDateKey(entry.occurredAt), "dayMonth")}, {formatUkTime(entry.occurredAt)}
              </time>
              <div className="min-w-0 flex-1">
                <p>
                  <span>{entry.actorName}</span>
                  {ACTOR_NOTE[entry.actorType] && (
                    <span className="text-muted-foreground"> ({ACTOR_NOTE[entry.actorType]})</span>
                  )}
                  {" · "}
                  <span className="rounded-[3px] bg-muted px-1.5 py-0.5">{ACTION_LABEL[entry.action]}</span>
                </p>
                <p className="text-muted-foreground">
                  <Link href={viewingHref(entry.viewingId)} prefetch={false} className="text-foreground underline-offset-2 hover:underline">
                    {entry.property ?? "Viewing"}
                  </Link>
                  {" · "}
                  <What entry={entry} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
