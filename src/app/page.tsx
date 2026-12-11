import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser, homeFor } from "@/lib/auth/current-user";
import { cn } from "@/lib/utils";

/**
 * Signed-in users go straight to the start page of their role. Everyone else
 * sees a short description of the app and a way to sign in.
 */
export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="font-semibold tracking-tight">Viewing Scheduler</span>
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-16 px-4 py-12 sm:px-6 sm:py-16">
        <section className="grid items-center gap-10 lg:grid-cols-[1fr_minmax(0,28rem)]">
          <div>
            <h1 className="max-w-xl text-4xl leading-tight tracking-tight sm:text-5xl">
              Property viewings, booked without clashes.
            </h1>
            <p className="mt-4 max-w-lg text-lg text-muted-foreground">
              One calendar for each letting agency. Agents book viewings, landlords see who is coming, and
              applicants confirm from a link.
            </p>
            <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "mt-8 px-6 text-base")}>
              Sign in
            </Link>
          </div>
          <WeekPreview />
        </section>

        <section aria-labelledby="roles-heading">
          <h2 id="roles-heading" className="text-2xl tracking-tight">
            Who it is for
          </h2>
          <ul className="mt-6 grid gap-4 md:grid-cols-3">
            {ROLES.map((role) => (
              <li key={role.name} className="rounded-lg border bg-card p-6">
                <h3 className="font-semibold">{role.name}</h3>
                <p className="mt-2 text-muted-foreground">{role.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="rules-heading">
          <h2 id="rules-heading" className="text-2xl tracking-tight">
            What it makes sure of
          </h2>
          <dl className="mt-6 grid rounded-lg border bg-card sm:grid-cols-2">
            {RULES.map((rule) => (
              <div key={rule.title} className="border-t p-6 first:border-t-0 sm:[&:nth-child(2)]:border-t-0 sm:odd:border-r">
                <dt className="font-semibold">{rule.title}</dt>
                <dd className="mt-1 text-muted-foreground">{rule.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t">
        <p className="mx-auto max-w-7xl px-4 py-6 text-sm text-muted-foreground sm:px-6">
          All names, addresses and viewings in this app are made up.
        </p>
      </footer>
    </div>
  );
}

const ROLES = [
  {
    name: "Agency admin",
    text: "Sees every agent's calendar, books and moves viewings for anyone, and reads the audit log.",
  },
  {
    name: "Agent",
    text: "Works in their own diary: books viewings, picks from suggested times, and moves or cancels them.",
  },
  {
    name: "Landlord",
    text: "Sees the upcoming viewings at their own properties, without applicant names.",
  },
];

const RULES = [
  {
    title: "Agencies stay apart",
    text: "Each agency only ever sees its own data. The database enforces this, not the screen.",
  },
  {
    title: "No double bookings",
    text: "An agent cannot be in two viewings at once, even when many bookings arrive together.",
  },
  {
    title: "A live calendar",
    text: "Day and week views update as colleagues book, and briefly mark what changed.",
  },
  {
    title: "Three suggestions",
    text: "The booking form suggests the three best agent and time options for a property, allowing for travel between viewings.",
  },
  {
    title: "A link for applicants",
    text: "Applicants are emailed a link to confirm, reschedule or cancel, without an account.",
  },
  {
    title: "An audit log",
    text: "Admins see who changed which viewing, how and when. Nobody can edit the record.",
  },
];

const PREVIEW_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const PREVIEW_TIMES = ["10:00", "10:30", "11:00", "11:30"];
/** Day and time index of the made-up viewings in the picture. */
const PREVIEW_VIEWINGS: { day: number; time: number; label: string; changed?: boolean }[] = [
  { day: 0, time: 1, label: "TO" },
  { day: 1, time: 0, label: "AK" },
  { day: 2, time: 2, label: "TO", changed: true },
  { day: 3, time: 1, label: "MJ" },
  { day: 4, time: 3, label: "AK" },
];

/** A static picture of a week in the calendar, for decoration only. */
function WeekPreview() {
  return (
    <div aria-hidden className="rounded-lg border bg-card p-4 text-xs">
      <div className="grid grid-cols-[3rem_repeat(5,minmax(0,1fr))] gap-1">
        <span />
        {PREVIEW_DAYS.map((day, i) => (
          <span
            key={day}
            className={cn("rounded px-1 py-1 text-center font-medium", i === 2 && "bg-mark text-mark-foreground")}
          >
            {day}
          </span>
        ))}
        {PREVIEW_TIMES.map((time, t) => (
          <div key={time} className="contents">
            <span className="py-2 text-muted-foreground">{time}</span>
            {PREVIEW_DAYS.map((day, d) => {
              const viewing = PREVIEW_VIEWINGS.find((v) => v.day === d && v.time === t);
              return (
                <span key={day} className="h-9 border-t">
                  {viewing && (
                    <span
                      className={cn(
                        "mt-1 flex h-7 items-center rounded border px-1.5 font-medium",
                        viewing.changed ? "border-mark bg-mark text-mark-foreground" : "bg-card",
                      )}
                    >
                      {viewing.label}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
