/**
 * Display of times in UK time (Europe/London), whatever the time zone of the
 * server or the viewer's device. Viewings are stored as UTC instants; these
 * functions only format them.
 */
export const UK_TIME_ZONE = "Europe/London";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: UK_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: UK_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** e.g. "Mon 14 Dec" */
export function formatUkDate(instant: string | Date): string {
  return dateFormat.format(new Date(instant));
}

/** e.g. "09:30" */
export function formatUkTime(instant: string | Date): string {
  return timeFormat.format(new Date(instant));
}
