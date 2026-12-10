import { isWarning, NOTICES, type Notice } from "@/lib/calendar/calendar";

/** The one-off message after a change: green for a confirmation, amber for a problem. */
export function NoticeMessage({ notice }: { notice: Notice }) {
  const tone = isWarning(notice) ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900";
  return (
    <p role="status" className={`rounded-md px-3 py-2 text-sm font-medium ${tone}`}>
      {NOTICES[notice]}
    </p>
  );
}
