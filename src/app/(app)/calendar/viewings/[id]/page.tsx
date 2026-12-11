import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelViewing, MoveForm } from "@/components/calendar/change-viewing";
import { SendLinkForm } from "@/components/calendar/send-link-form";
import { NoticeMessage } from "@/components/notice-message";
import { requireUser } from "@/lib/auth/current-user";
import { calendarHref, hasStarted, readNotice } from "@/lib/calendar/calendar";
import { viewingById, visibleAgents } from "@/lib/data/viewings";
import { formatDateKey, formatUkTime, ukDateKey, ukToday } from "@/lib/time/uk-time";

export const metadata: Metadata = { title: "Viewing · Viewing Scheduler" };

/**
 * One viewing: details, the applicant's confirmation and link, move and
 * cancel. RLS decides whether the user may see it at all (an agent only their
 * own); otherwise it is a 404, the same as an id that does not exist.
 */
export default async function ViewingPage({ params, searchParams }: PageProps<"/calendar/viewings/[id]">) {
  const user = await requireUser(["admin", "agent"]);
  const { id } = await params;
  const notice = readNotice(await searchParams);
  const viewing = await viewingById(id);
  if (!viewing) notFound();
  const agents = user.role === "admin" ? await visibleAgents() : [];

  const today = ukToday();
  const date = ukDateKey(viewing.startsAt);
  const time = formatUkTime(viewing.startsAt);
  const cancelled = viewing.status === "cancelled";
  const past = hasStarted(viewing.startsAt);

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <Link href={calendarHref({ view: "day", date, agentId: null }, today)} className="text-sm text-muted-foreground hover:underline">
        ← Back to {formatDateKey(date)}
      </Link>
      <div>
        <h1 className="text-3xl tracking-tight sm:text-4xl">
          {formatDateKey(date, "long")}, {time}–{formatUkTime(viewing.endsAt)}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">UK time</p>
      </div>
      {notice && <NoticeMessage notice={notice} />}
      {cancelled && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">This viewing has been cancelled.</p>
      )}

      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] rounded-lg border bg-card px-5 text-sm sm:px-6 [&>*]:border-t [&>*]:py-2.5 [&>*:nth-child(-n+2)]:border-t-0">
        <dt className="text-muted-foreground">Property</dt>
        <dd>
          {viewing.propertyAddress}, {viewing.propertyPostcode}
        </dd>
        <dt className="text-muted-foreground">Agent</dt>
        <dd>{viewing.agentName}</dd>
        <dt className="text-muted-foreground">Applicant</dt>
        <dd>{viewing.applicantName}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd className="break-all">{viewing.applicantEmail}</dd>
        {viewing.applicantPhone && (
          <>
            <dt className="text-muted-foreground">Phone</dt>
            <dd>{viewing.applicantPhone}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Confirmed</dt>
        <dd>
          {viewing.confirmedAt
            ? `Yes, on ${formatDateKey(ukDateKey(viewing.confirmedAt), "dayMonth")} at ${formatUkTime(viewing.confirmedAt)}`
            : "Not yet"}
        </dd>
      </dl>

      {!cancelled && past && <p className="text-sm text-muted-foreground">This viewing has started or is over and can no longer be changed.</p>}
      {!cancelled && !past && (
        <>
          <section aria-labelledby="link-heading" className="flex flex-col gap-2 rounded-lg border bg-card p-5 sm:p-6">
            <h2 id="link-heading" className="text-lg">
              Applicant link
            </h2>
            <p className="text-sm text-muted-foreground">
              The applicant is emailed a link to confirm, choose another time or cancel, when the viewing is booked
              and when it is moved. Sending a new link makes earlier ones stop working.
            </p>
            <SendLinkForm viewingId={viewing.id} />
          </section>
          <section aria-labelledby="move-heading" className="flex flex-col gap-3 rounded-lg border bg-card p-5 sm:p-6">
            <h2 id="move-heading" className="text-lg">
              Move
            </h2>
            <MoveForm viewingId={viewing.id} date={date} time={time} agentId={viewing.agentId} agents={agents} />
          </section>
          <section aria-label="Cancel" className="rounded-lg border bg-card p-5 sm:p-6">
            <CancelViewing viewingId={viewing.id} />
          </section>
        </>
      )}
    </div>
  );
}
