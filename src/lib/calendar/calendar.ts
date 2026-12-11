/**
 * Calendar logic with no React or database code, so it can be unit tested:
 * reading the URL, building links, the half-hour rows and placing viewings.
 * Viewings are placed by their UK date and UK start time ("09:30"), which is
 * what people read on the page, also in the weeks the clocks change.
 */
import {
  addDays,
  formatUkTime,
  parseDateKey,
  startOfWeek,
  ukDateKey,
  ukInstant,
  type DateKey,
} from "@/lib/time/uk-time";

export type CalendarView = "day" | "week";

export interface CalendarState {
  /** null: no choice in the URL; phones show the day, larger screens the week. */
  view: CalendarView | null;
  date: DateKey;
  agentId: string | null;
}

/** The fields of a viewing the calendar needs. */
export interface PlacedViewing {
  startsAt: string;
}

type SearchParams = Record<string, string | string[] | undefined>;

/** A search parameter's first value. */
export function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Link to the booking form, filled in with a date, time and agent where known. */
export function newViewingHref(prefill: { date: DateKey; time?: string; agentId?: string | null }): string {
  const params = new URLSearchParams({ date: prefill.date });
  if (prefill.time) params.set("time", prefill.time);
  if (prefill.agentId) params.set("agent", prefill.agentId);
  return `/calendar/new?${params}`;
}

/** True once the viewing's start time has passed (it can then no longer be changed). */
export function hasStarted(startsAt: string, now: Date = new Date()): boolean {
  return new Date(startsAt).getTime() <= now.getTime();
}

/** True if a half-hour slot on a UK date is still in the future (so it can be booked). */
export function isFutureSlot(date: DateKey, slot: string, now: Date = new Date()): boolean {
  return ukInstant(date, slot).getTime() > now.getTime();
}

/** True if `now` falls inside a half-hour slot on a UK date (the calendar marks that row). */
export function isCurrentSlot(date: DateKey, slot: string, now: Date = new Date()): boolean {
  const start = ukInstant(date, slot).getTime();
  return start <= now.getTime() && now.getTime() < start + 30 * 60_000;
}

/** Link to one viewing's page (details, move, cancel). */
export function viewingHref(id: string): string {
  return `/calendar/viewings/${id}`;
}

/** Confirmation after a change, shown once on the page the user is sent back to. */
export const NOTICES = {
  booked: "Viewing booked.",
  moved: "Viewing moved.",
  cancelled: "Viewing cancelled.",
  bookedNoEmail:
    "Viewing booked, but the email to the applicant could not be sent. Open the viewing to send the link again.",
  movedNoEmail:
    "Viewing moved, but the email to the applicant could not be sent. Open the viewing to send the link again.",
  linkSent: "A new link has been emailed to the applicant. Earlier links no longer work.",
  linkNotSent: "The email could not be sent, and earlier links may no longer work. Please try again.",
} as const;
export type Notice = keyof typeof NOTICES;

/** Notices that report a problem (shown as a warning, not a confirmation). */
export function isWarning(notice: Notice): boolean {
  return notice === "bookedNoEmail" || notice === "movedNoEmail" || notice === "linkNotSent";
}

export function readNotice(params: SearchParams): Notice | null {
  const value = first(params.notice);
  // Object.hasOwn, not `in`: "toString" is `in` every object.
  return value && Object.hasOwn(NOTICES, value) ? (value as Notice) : null;
}

/** The day view of `date` with a confirmation, where the user lands after a change. */
export function afterChangeHref(date: DateKey, notice: Notice, today: DateKey): string {
  const href = calendarHref({ view: "day", date, agentId: null }, today);
  return `${href}${href.includes("?") ? "&" : "?"}notice=${notice}`;
}

/**
 * The calendar state from the URL. Unknown values fall back to defaults; an
 * agent id is kept only if it is one of `agentIds` (the admin's own agents).
 */
export function readCalendarParams(params: SearchParams, today: DateKey, agentIds: readonly string[]): CalendarState {
  const view = first(params.view);
  const agent = first(params.agent);
  return {
    view: view === "day" || view === "week" ? view : null,
    date: parseDateKey(first(params.date)) ?? today,
    agentId: agent && agentIds.includes(agent) ? agent : null,
  };
}

/** Link to a calendar state. Defaults are left out to keep URLs short. */
export function calendarHref(state: { view: CalendarView | null; date: DateKey; agentId: string | null }, today: DateKey): string {
  const params = new URLSearchParams();
  if (state.view) params.set("view", state.view);
  if (state.date !== today) params.set("date", state.date);
  if (state.agentId) params.set("agent", state.agentId);
  const query = params.toString();
  return query ? `/calendar?${query}` : "/calendar";
}

/** The date one step back or forward: a day in the day view, a week in the week view. */
export function stepDate(date: DateKey, view: CalendarView, direction: -1 | 1): DateKey {
  return addDays(date, direction * (view === "day" ? 1 : 7));
}

/** The seven dates, Monday to Sunday, of the week containing `date`. */
export function weekDates(date: DateKey): DateKey[] {
  const monday = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

const DEFAULT_FIRST_SLOT = "08:00";
const DEFAULT_END = "19:00";

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Half-hour row labels from 08:00 to 18:30, widened if a viewing starts
 * earlier or later, so no viewing falls outside the grid.
 */
export function halfHourSlots(viewings: readonly PlacedViewing[]): string[] {
  let start = toMinutes(DEFAULT_FIRST_SLOT);
  let end = toMinutes(DEFAULT_END);
  for (const viewing of viewings) {
    const minutes = toMinutes(formatUkTime(viewing.startsAt));
    const slot = minutes - (minutes % 30);
    start = Math.min(start, slot);
    end = Math.max(end, slot + 30);
  }
  const slots: string[] = [];
  for (let m = start; m < end; m += 30) slots.push(toTime(m));
  return slots;
}

/** Key of the cell a viewing goes in: UK date and the UK half hour it starts in. */
export function cellKey(date: DateKey, slot: string): string {
  return `${date} ${slot}`;
}

/** Viewings grouped by cell, in the order given. */
export function groupByCell<T extends PlacedViewing>(viewings: readonly T[]): Map<string, T[]> {
  const cells = new Map<string, T[]>();
  for (const viewing of viewings) {
    const minutes = toMinutes(formatUkTime(viewing.startsAt));
    const key = cellKey(ukDateKey(viewing.startsAt), toTime(minutes - (minutes % 30)));
    const list = cells.get(key);
    if (list) list.push(viewing);
    else cells.set(key, [viewing]);
  }
  return cells;
}
