import { isWarning, NOTICES, type Notice } from "@/lib/calendar/calendar";

/** The one-off message after a change: highlighter for a confirmation, amber for a problem. */
export function NoticeMessage({ notice }: { notice: Notice }) {
  const tone = isWarning(notice)
    ? "border border-amber-300 bg-amber-50 text-amber-950"
    : "border border-mark bg-mark/40 text-foreground";
  return (
    <p role="status" className={`rounded-md px-3 py-2 text-sm ${tone}`}>
      {NOTICES[notice]}
    </p>
  );
}
