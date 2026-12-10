/**
 * UK time (Europe/London) for display and for working out calendar days,
 * whatever the time zone of the server or the viewer's device. Viewings are
 * stored as UTC instants; a calendar day in the UK is 23 hours long on the
 * day the clocks go forward and 25 hours on the day they go back, so day and
 * week boundaries are computed here instead of by adding 24-hour steps.
 */
export const UK_TIME_ZONE = "Europe/London";

/** A calendar date in the UK, "YYYY-MM-DD". */
export type DateKey = string;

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

const partsFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: UK_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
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

function ukParts(instant: Date) {
  const parts: Record<string, string> = {};
  for (const part of partsFormat.formatToParts(instant)) parts[part.type] = part.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The UK calendar date of an instant, e.g. 2027-06-30T23:30Z â†’ "2027-07-01". */
export function ukDateKey(instant: string | Date): DateKey {
  const p = ukParts(new Date(instant));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Today's date in the UK. */
export function ukToday(now: Date = new Date()): DateKey {
  return ukDateKey(now);
}

/** Minutes the UK is ahead of UTC at an instant: 0 (GMT) or 60 (BST). */
export function ukOffsetMinutes(instant: Date): number {
  const p = ukParts(instant);
  const wallClockAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSeconds = instant.getTime() - instant.getUTCMilliseconds();
  return Math.round((wallClockAsUtc - wholeSeconds) / 60_000);
}

function splitKey(key: DateKey): [number, number, number] {
  const [y, m, d] = key.split("-").map(Number);
  return [y, m, d];
}

/** "YYYY-MM-DD" from a URL, or null if it is not a real date. */
export function parseDateKey(value: string | undefined | null): DateKey | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = splitKey(value);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? value : null;
}

/** Calendar arithmetic on dates (no times involved, so clock changes do not matter here). */
export function addDays(key: DateKey, days: number): DateKey {
  const [y, m, d] = splitKey(key);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = Monday â€¦ 6 = Sunday. */
export function weekdayIndex(key: DateKey): number {
  const [y, m, d] = splitKey(key);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** The Monday of the week containing the date (weeks run Monday to Sunday). */
export function startOfWeek(key: DateKey): DateKey {
  return addDays(key, -weekdayIndex(key));
}

/**
 * The instant UK midnight starts this date. UK clocks change at 01:00 UTC, so
 * midnight is never skipped or repeated: one correction for the offset is enough.
 */
export function ukMidnight(key: DateKey): Date {
  const [y, m, d] = splitKey(key);
  const asUtc = Date.UTC(y, m - 1, d);
  const guess = asUtc - ukOffsetMinutes(new Date(asUtc)) * 60_000;
  return new Date(asUtc - ukOffsetMinutes(new Date(guess)) * 60_000);
}

/**
 * The instant a UK wall-clock time happens, e.g. ("2027-03-28", "10:00") →
 * 09:00 UTC (BST) and ("2027-03-27", "10:00") → 10:00 UTC (GMT). The hour the
 * clocks skip or repeat (01:00–02:00 on a change night) has no single answer;
 * it is outside any working hours, and the database refuses such bookings.
 */
export function ukInstant(key: DateKey, time: string): Date {
  const [y, m, d] = splitKey(key);
  const [h, min] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, m - 1, d, h, min);
  const guess = asUtc - ukOffsetMinutes(new Date(asUtc)) * 60_000;
  return new Date(asUtc - ukOffsetMinutes(new Date(guess)) * 60_000);
}

/** "HH:MM" on the half-hour grid, e.g. from a form. */
export function parseHalfHour(value: string | undefined | null): string | null {
  return value && /^([01]\d|2[0-3]):(00|30)$/.test(value) ? value : null;
}

/** The instants from UK midnight at the start of `key` to UK midnight `days` later. */
export function ukDayRange(key: DateKey, days = 1): { from: Date; to: Date } {
  return { from: ukMidnight(key), to: ukMidnight(addDays(key, days)) };
}

/** A UK clock change within the dates, if there is one. */
export function clockChangeBetween(
  first: DateKey,
  days: number,
): { date: DateKey; direction: "forward" | "back" } | null {
  for (let i = 0; i < days; i++) {
    const date = addDays(first, i);
    const { from, to } = ukDayRange(date);
    const before = ukOffsetMinutes(from);
    const after = ukOffsetMinutes(to);
    if (before !== after) return { date, direction: after > before ? "forward" : "back" };
  }
  return null;
}

const keyFormats = {
  short: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
  long: new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }),
  dayMonth: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }),
  dayMonthYear: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }),
};

/**
 * A date as text: "Mon 14 Dec" (short), "Monday 14 December 2026" (long),
 * "14 Dec" (dayMonth) or "14 Dec 2026" (dayMonthYear).
 */
export function formatDateKey(key: DateKey, style: keyof typeof keyFormats = "short"): string {
  const [y, m, d] = splitKey(key);
  const noon = new Date(Date.UTC(y, m - 1, d, 12));
  // Assembled from parts: ICU versions differ on punctuation ("Sunday, 28 March").
  const parts: Record<string, string> = {};
  for (const part of keyFormats[style].formatToParts(noon)) parts[part.type] = part.value;
  return [parts.weekday, parts.day, parts.month, parts.year].filter(Boolean).join(" ");
}
