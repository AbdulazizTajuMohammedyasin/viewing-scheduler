import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApplicantPanel } from "@/components/applicant/applicant-panel";
import { first } from "@/lib/calendar/calendar";
import { applicantFreeTimes, applicantViewing } from "@/lib/data/applicant";
import { parseDateKey, ukToday } from "@/lib/time/uk-time";

export const metadata: Metadata = {
  title: "Your viewing",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const DONE = {
  confirmed: "Thank you. Your attendance is confirmed.",
  moved: "Your viewing has been moved to the time below.",
} as const;

/**
 * The page an applicant's email links to. No login: the token in the URL is
 * the only key, and the database checks it on every call. Any bad link
 * (unknown, edited, replaced, expired, cancelled, started) shows the same
 * "not valid" page (not-found.tsx, HTTP 404).
 */
export default async function ApplicantPage({ params, searchParams }: PageProps<"/v/[token]">) {
  const { token } = await params;
  const query = await searchParams;
  const viewing = await applicantViewing(token);
  if (!viewing) notFound();

  const today = ukToday();
  const requested = parseDateKey(first(query.date));
  const date = requested && requested >= today ? requested : null;
  const freeTimes = date ? await applicantFreeTimes(token, date) : null;
  if (date && freeTimes === null) notFound();

  const doneKey = first(query.done);
  const done = doneKey && Object.hasOwn(DONE, doneKey) ? DONE[doneKey as keyof typeof DONE] : null;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
      <ApplicantPanel token={token} viewing={viewing} today={today} date={date} freeTimes={freeTimes} done={done} />
    </main>
  );
}
