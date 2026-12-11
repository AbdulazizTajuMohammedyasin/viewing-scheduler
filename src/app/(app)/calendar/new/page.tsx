import type { Metadata } from "next";
import Link from "next/link";
import { BookingForm } from "@/components/calendar/booking-form";
import { requireUser } from "@/lib/auth/current-user";
import { calendarHref, first } from "@/lib/calendar/calendar";
import { agencyProperties, visibleAgents } from "@/lib/data/viewings";
import { parseDateKey, parseHalfHour, ukToday } from "@/lib/time/uk-time";

export const metadata: Metadata = { title: "New viewing · Viewing Scheduler" };

/** Booking form, filled in from the calendar slot that was clicked (?date=&time=&agent=). */
export default async function NewViewingPage({ searchParams }: PageProps<"/calendar/new">) {
  const user = await requireUser(["admin", "agent"]);
  const params = await searchParams;
  const [properties, agents] = await Promise.all([
    agencyProperties(),
    user.role === "admin" ? visibleAgents() : Promise.resolve([]),
  ]);

  const today = ukToday();
  const date = parseDateKey(first(params.date)) ?? today;
  const agent = first(params.agent);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href={calendarHref({ view: "day", date, agentId: null }, today)} className="text-sm text-muted-foreground hover:underline">
        ← Back to the calendar
      </Link>
      <h1 className="rise text-3xl sm:text-[2.5rem] sm:leading-tight">New viewing</h1>
      <BookingForm
        properties={properties}
        agents={agents}
        ownName={user.role === "agent" ? user.fullName : null}
        initial={{
          date,
          time: parseHalfHour(first(params.time)) ?? "",
          agent: agent && agents.some((a) => a.id === agent) ? agent : "",
        }}
      />
    </div>
  );
}
