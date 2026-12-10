import type { Metadata } from "next";
import { ViewingList } from "@/components/viewing-list";
import { requireUser } from "@/lib/auth/current-user";
import { upcomingViewings } from "@/lib/data/viewings";

export const metadata: Metadata = { title: "Calendar · Viewing Scheduler" };

/** Admins and agents. Landlords are sent to /viewings. */
export default async function CalendarPage() {
  const user = await requireUser(["admin", "agent"]);
  const viewings = await upcomingViewings(user);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">{user.role === "admin" ? "Agency viewings" : "My viewings"}</h1>
        <p className="text-sm text-muted-foreground">Upcoming viewings. All times are UK time.</p>
      </div>
      <ViewingList viewings={viewings} emptyText="No upcoming viewings." />
    </div>
  );
}
