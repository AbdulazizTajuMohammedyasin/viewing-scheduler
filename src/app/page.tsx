import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDown,
  Building2,
  CalendarCheck2,
  Clock3,
  History,
  Link2,
  MailCheck,
  MapPin,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { CSSProperties } from "react";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser, homeFor } from "@/lib/auth/current-user";
import { cn } from "@/lib/utils";

/**
 * Signed-in users go straight to the start page of their role. Everyone else
 * sees what the app does and a way to sign in. The page is static: the motion
 * is CSS only (a load sequence for the hero, scroll-linked reveals below it),
 * and it is switched off for people who ask for reduced motion.
 */
export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));

  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      {/* Reading progress along the top edge. */}
      <div aria-hidden="true" className="scroll-progress fixed inset-x-0 top-0 z-50 h-0.5 bg-mark" />

      <header className="sticky top-3 z-40 px-3 sm:top-4">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 rounded-full border bg-card/80 pr-2 pl-4 shadow-lift backdrop-blur-md sm:pl-5">
          <Link href="/" className="flex items-center gap-2 font-heading text-lg">
            <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-lg bg-mark text-sm">
              V
            </span>
            Viewing Scheduler
          </Link>
          <nav aria-label="Sections" className="ml-auto hidden items-center gap-1 text-sm text-muted-foreground md:flex">
            <a href="#how" className="rounded-full px-3 py-1.5 transition-colors hover:bg-muted hover:text-foreground">
              How it works
            </a>
            <a href="#rules" className="rounded-full px-3 py-1.5 transition-colors hover:bg-muted hover:text-foreground">
              Safeguards
            </a>
            <a href="#roles" className="rounded-full px-3 py-1.5 transition-colors hover:bg-muted hover:text-foreground">
              Who it is for
            </a>
          </nav>
          <Link href="/login" className={cn(buttonVariants({ size: "sm" }), "ml-auto h-9 rounded-full px-4 md:ml-2")}>
            Sign in
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Hero: one orchestrated entrance; the product shot then settles as you scroll. */}
        <section className="px-4 pt-16 pb-12 text-center sm:pt-24">
          <p
            className="rise mx-auto inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground shadow-soft"
            style={{ "--i": 0 } as CSSProperties}
          >
            <span className="size-1.5 rounded-full bg-emerald-500" />
            For letting agencies, their agents and landlords
          </p>
          <h1
            className="rise mx-auto mt-6 max-w-4xl text-[2.75rem] leading-[1.02] text-balance sm:text-7xl lg:text-[5.5rem]"
            style={{ "--i": 1 } as CSSProperties}
          >
            Property viewings, booked without clashes.
          </h1>
          <p
            className="rise mx-auto mt-6 max-w-xl text-lg text-pretty text-muted-foreground sm:text-xl"
            style={{ "--i": 2 } as CSSProperties}
          >
            One live calendar for each letting agency. Agents book viewings, landlords see who is coming, and applicants
            confirm from a link.
          </p>
          <div className="rise mt-9 flex flex-wrap items-center justify-center gap-3" style={{ "--i": 3 } as CSSProperties}>
            <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full px-7 text-base")}>
              Sign in
            </Link>
            <a
              href="#how"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full px-6 text-base")}
            >
              See how it works
              <ArrowDown aria-hidden="true" />
            </a>
          </div>
        </section>

        <section aria-label="The calendar" className="px-3 pb-24 sm:px-6">
          <div className="reveal-grow mx-auto max-w-6xl origin-top">
            <ProductShot />
          </div>
        </section>

        {/* How a viewing gets booked: a real sequence, so it is numbered. */}
        <section id="how" aria-labelledby="how-heading" className="scroll-mt-24 border-y bg-card px-4 py-24 sm:py-32">
          <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 id="how-heading" className="text-4xl leading-tight text-balance sm:text-5xl">
                From a free half hour to a confirmed viewing.
              </h2>
              <p className="mt-5 max-w-md text-lg text-muted-foreground">
                Every step happens in one place, and every colleague sees it the moment it happens.
              </p>
            </div>
            <ol className="flex flex-col gap-5">
              {STEPS.map((step, i) => (
                <li key={step.title} className="reveal rounded-2xl border bg-background p-6 sm:p-7">
                  <div className="flex items-start gap-5">
                    <span
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground font-heading text-lg text-mark"
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-heading text-xl">{step.title}</h3>
                      <p className="mt-1.5 text-muted-foreground">{step.text}</p>
                      <div className="mt-5">{step.visual}</div>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* What the database guarantees. */}
        <section id="rules" aria-labelledby="rules-heading" className="scroll-mt-24 px-4 py-24 sm:py-32">
          <div className="mx-auto max-w-6xl">
            <h2 id="rules-heading" className="reveal max-w-3xl text-4xl leading-tight text-balance sm:text-5xl">
              What it makes sure of, even when everyone clicks at once.
            </h2>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              <article className="reveal flex flex-col justify-between rounded-3xl bg-foreground p-7 text-background sm:p-9 md:col-span-2 md:row-span-2">
                <div>
                  <ShieldCheck aria-hidden="true" className="size-7 text-mark" />
                  <h3 className="mt-5 font-heading text-3xl sm:text-4xl">No double bookings</h3>
                  <p className="mt-3 max-w-md text-background/70 sm:text-lg">
                    An agent cannot be in two viewings at once, and a property cannot host two. The database refuses the
                    clash, even when many bookings arrive together.
                  </p>
                </div>
                <div className="mt-10 flex flex-wrap items-end gap-x-6 gap-y-3">
                  <p className="font-heading text-7xl leading-none text-mark sm:text-8xl">20 → 1</p>
                  <p className="max-w-56 pb-1.5 text-sm text-background/70">
                    Twenty requests for the same slot at the same moment: one booking, nineteen clear refusals.
                  </p>
                </div>
              </article>
              {RULES.map(({ title, text, icon: Icon }) => (
                <article key={title} className="reveal rounded-3xl border bg-card p-7">
                  <Icon aria-hidden="true" className="size-6" />
                  <h3 className="mt-4 font-heading text-xl">{title}</h3>
                  <p className="mt-1.5 text-muted-foreground">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Who it is for. */}
        <section id="roles" aria-labelledby="roles-heading" className="scroll-mt-24 border-t bg-card px-4 py-24 sm:py-32">
          <div className="mx-auto max-w-6xl">
            <h2 id="roles-heading" className="reveal text-4xl leading-tight sm:text-5xl">
              Who it is for
            </h2>
            <ul className="mt-12 grid gap-4 md:grid-cols-3">
              {ROLES.map(({ name, text, icon: Icon, start }) => (
                <li key={name} className="reveal flex flex-col rounded-3xl border bg-background p-7">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-mark">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="mt-5 font-heading text-2xl">{name}</h3>
                  <p className="mt-2 text-muted-foreground">{text}</p>
                  <p className="mt-auto border-t pt-4 text-sm">
                    <span className="text-muted-foreground">Starts on </span>
                    {start}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="demo-heading" className="px-3 py-20 sm:px-6">
          <div className="reveal mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-foreground px-6 py-16 text-center text-background sm:py-20">
            <h2 id="demo-heading" className="mx-auto max-w-2xl text-4xl leading-tight text-balance sm:text-6xl">
              Two agencies are already set up.
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-background/70 sm:text-lg">
              Sign in as an admin, an agent or a landlord with the demo accounts, and try to make it double-book.
            </p>
            <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "mt-9 h-12 rounded-full px-7 text-base")}>
              Open the demo
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-muted-foreground">
          <span className="font-heading text-base text-foreground">Viewing Scheduler</span>
          <p>All names, addresses and viewings in this app are made up.</p>
        </div>
      </footer>
    </div>
  );
}

const STEPS = [
  {
    title: "Pick a property and a day",
    text: "The booking form asks for the three best agent and time options, allowing for travel between viewings.",
    visual: (
      <div aria-hidden="true" className="grid gap-2 sm:grid-cols-3">
        {[
          { time: "10:30", who: "Tom Fletcher", note: "No extra travel", on: true },
          { time: "12:00", who: "Aisha Bello", note: "Adds 8 min" },
          { time: "09:00", who: "Tom Fletcher", note: "Adds 14 min" },
        ].map((s) => (
          <div key={s.time + s.who} className={cn("rounded-xl border bg-card p-3 text-sm", s.on && "border-foreground bg-mark/40")}>
            <p className="font-semibold">{s.time}</p>
            <p className="truncate text-muted-foreground">{s.who}</p>
            <p className="text-xs text-muted-foreground">{s.note}</p>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "Book it",
    text: "The database checks the agent's working hours in UK time and refuses a clash for the agent or the property.",
    visual: (
      <div aria-hidden="true" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-800">
          <CalendarCheck2 className="size-4" /> Viewing booked
        </span>
        <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">27 Millpond Street, Monday 10:30</span>
      </div>
    ),
  },
  {
    title: "The applicant gets a link",
    text: "No account needed: they confirm, pick another time or cancel from the emailed link, which stops working when the viewing starts.",
    visual: (
      <div aria-hidden="true" className="flex items-center gap-3 rounded-xl border bg-card p-3 text-sm">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <MailCheck className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-medium">Your viewing on Monday at 10:30</p>
          <p className="truncate text-muted-foreground">Confirm, pick another time or cancel</p>
        </div>
      </div>
    ),
  },
  {
    title: "Everyone sees it, live",
    text: "Open calendars update by themselves and briefly mark what someone else changed. Every change lands in the audit log.",
    visual: (
      <div aria-hidden="true" className="flex flex-wrap items-center gap-3 text-sm">
        <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 font-medium text-emerald-700">
          <span className="size-2 animate-pulse rounded-full bg-emerald-500 motion-reduce:animate-none" /> Live
        </span>
        <span className="rounded-lg bg-mark px-2.5 py-1 font-medium">27 Millpond Street just changed</span>
      </div>
    ),
  },
];

const RULES = [
  {
    title: "Agencies stay apart",
    text: "Each agency only ever sees its own data. The database enforces this, not the screen.",
    icon: Building2,
  },
  {
    title: "UK time, all year",
    text: "Working hours and the calendar follow the UK clock, including the days the clocks change.",
    icon: Clock3,
  },
  {
    title: "Links that expire",
    text: "Applicant links are stored only as a fingerprint and stop working once replaced or once the viewing starts.",
    icon: Link2,
  },
  {
    title: "An audit log",
    text: "Admins see who changed which viewing, how and when. Nobody can edit the record.",
    icon: History,
  },
];

const ROLES = [
  {
    name: "Agency admin",
    text: "Sees every agent's calendar, books and moves viewings for anyone, and reads the audit log.",
    start: "the agency's calendar",
    icon: Building2,
  },
  {
    name: "Agent",
    text: "Works in their own diary: books viewings, picks from suggested times, and moves or cancels them.",
    start: "their own diary",
    icon: UserRound,
  },
  {
    name: "Landlord",
    text: "Sees the upcoming viewings at their own properties, without applicant names.",
    start: "viewings at their properties",
    icon: MapPin,
  },
];

const DAYS = ["Mon 7", "Tue 8", "Wed 9", "Thu 10", "Fri 11"];
const TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00"];
/** Made-up viewings in the picture: day, start row, agent tint, address. */
const SHOT_VIEWINGS = [
  { day: 0, row: 1, tone: 3, address: "Flat 3, 12 Wharfside", who: "Ella Morgan" },
  { day: 0, row: 2, tone: 1, address: "9 Rope Walk Mews", who: "Sofia Rossi" },
  { day: 1, row: 3, tone: 2, address: "Flat 8, 4 Quayside", who: "Hana Sato" },
  { day: 2, row: 0, tone: 1, address: "Flat 3, 12 Wharfside", who: "Jonas Berg" },
  { day: 2, row: 5, tone: 3, address: "6 Saltmarsh Close", who: "Fatima Zahra" },
  { day: 3, row: 2, tone: 3, address: "9 Rope Walk Mews", who: "Ella Morgan" },
  { day: 3, row: 6, tone: 2, address: "Flat 21, Lockkeeper's", who: "Sofia Rossi" },
  { day: 4, row: 1, tone: 1, address: "140 Canal Side", who: "Liam O'Brien", changed: true },
];
const TONE_CLASS: Record<number, string> = {
  1: "bg-agent-1 text-agent-1-ink",
  2: "bg-agent-2 text-agent-2-ink",
  3: "bg-agent-3 text-agent-3-ink",
};

/** A static picture of the admin's week, for decoration only. */
function ProductShot() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-2xl border bg-card shadow-float sm:rounded-3xl">
      <div className="flex items-center gap-2 border-b bg-muted/50 px-4 py-3">
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="size-2.5 rounded-full bg-foreground/15" />
      </div>
      <div className="flex">
        <div className="hidden w-48 shrink-0 flex-col gap-1 border-r p-3 text-left text-sm md:flex">
          <div className="mb-4 flex items-center gap-2 px-1">
            <span className="flex size-7 items-center justify-center rounded-lg bg-mark font-heading text-sm">T</span>
            <span className="font-semibold">Thamesgate</span>
          </div>
          <span className="flex items-center gap-2 rounded-lg bg-foreground px-2.5 py-1.5 font-medium text-background">
            <CalendarCheck2 className="size-4 text-mark" /> Calendar
          </span>
          <span className="flex items-center gap-2 px-2.5 py-1.5 text-muted-foreground">
            <History className="size-4" /> Audit log
          </span>
        </div>
        <div className="min-w-0 flex-1 p-4 text-left sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-heading text-xl sm:text-2xl">Agency viewings</p>
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              <span className="size-1.5 rounded-full bg-emerald-500" /> Live
            </span>
          </div>
          <div className="overflow-hidden rounded-xl border text-[11px] sm:text-xs">
            <div className="grid grid-cols-[2.75rem_repeat(5,minmax(0,1fr))] border-b bg-card">
              <span />
              {DAYS.map((d, i) => (
                <span key={d} className="border-l px-2 py-2 font-medium">
                  <span className={cn("rounded-md px-1.5 py-0.5", i === 4 && "bg-mark")}>{d}</span>
                </span>
              ))}
            </div>
            {TIMES.map((time, row) => (
              <div key={time} className="grid grid-cols-[2.75rem_repeat(5,minmax(0,1fr))]">
                <span className="border-t px-2 pt-1 text-right text-muted-foreground">{time}</span>
                {DAYS.map((d, day) => {
                  const v = SHOT_VIEWINGS.find((x) => x.day === day && x.row === row);
                  return (
                    <span key={d} className={cn("h-11 border-t border-l p-1 sm:h-12", day === 4 && "bg-mark/[0.07]")}>
                      {v && (
                        <span
                          className={cn(
                            "block h-full overflow-hidden rounded-md px-1.5 py-1 ring-1 ring-black/[0.06] ring-inset",
                            TONE_CLASS[v.tone],
                            v.changed && "animate-pulse motion-reduce:animate-none",
                          )}
                        >
                          <span className="block truncate font-medium">{v.address}</span>
                          <span className="hidden truncate opacity-70 sm:block">{v.who}</span>
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
