import type { Metadata } from "next";
import { LiveRefresh } from "@/components/live-refresh";
import { ViewingList } from "@/components/viewing-list";
import { requireUser } from "@/lib/auth/current-user";
import { upcomingViewings } from "@/lib/data/viewings";

export const metadata: Metadata = { title: "Viewings · Viewing Scheduler" };

/** Landlords: read-only list of viewings at their own properties. Staff are sent to /calendar. */
export default async function LandlordViewingsPage() {
  const user = await requireUser(["landlord"]);
  const viewings = await upcomingViewings(user);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl tracking-tight sm:text-4xl">Viewings at your properties</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Upcoming viewings, read-only. All times are UK time. Contact the agency to make changes.
          </p>
        </div>
        <LiveRefresh />
      </div>
      <ViewingList viewings={viewings} emptyText="No upcoming viewings at your properties." />
    </div>
  );
}
