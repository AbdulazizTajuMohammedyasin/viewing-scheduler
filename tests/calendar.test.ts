import { describe, expect, it } from "vitest";
import {
  afterChangeHref,
  hasStarted,
  isCurrentSlot,
  isFutureSlot,
  newViewingHref,
  readNotice,
  calendarHref,
  cellKey,
  groupByCell,
  halfHourSlots,
  readCalendarParams,
  stepDate,
  weekDates,
} from "@/lib/calendar/calendar";
import { travelNote, type Suggestion } from "@/lib/calendar/suggestions";

const TODAY = "2027-03-24";
const AGENT = "11111111-1111-4111-8111-111111111111";

describe("calendar URL", () => {
  it("falls back to today and the screen-size default when the URL has nothing", () => {
    expect(readCalendarParams({}, TODAY, [])).toEqual({ view: null, date: TODAY, agentId: null });
  });

  it("ignores invalid values and agents outside the admin's agency", () => {
    const state = readCalendarParams({ view: "month", date: "2027-02-30", agent: "someone-else" }, TODAY, [AGENT]);
    expect(state).toEqual({ view: null, date: TODAY, agentId: null });
    expect(readCalendarParams({ view: "week", date: "2027-03-28", agent: AGENT }, TODAY, [AGENT])).toEqual({
      view: "week",
      date: "2027-03-28",
      agentId: AGENT,
    });
  });

  it("builds short links that read back to the same state", () => {
    expect(calendarHref({ view: null, date: TODAY, agentId: null }, TODAY)).toBe("/calendar");
    const href = calendarHref({ view: "day", date: "2027-03-28", agentId: AGENT }, TODAY);
    expect(href).toBe(`/calendar?view=day&date=2027-03-28&agent=${AGENT}`);
    const params = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(readCalendarParams(params, TODAY, [AGENT])).toEqual({ view: "day", date: "2027-03-28", agentId: AGENT });
  });

  it("links to the booking form and back to the changed day with a confirmation", () => {
    expect(newViewingHref({ date: "2027-03-28", time: "10:00", agentId: AGENT })).toBe(
      `/calendar/new?date=2027-03-28&time=10%3A00&agent=${AGENT}`,
    );
    expect(newViewingHref({ date: TODAY })).toBe(`/calendar/new?date=${TODAY}`);
    expect(afterChangeHref("2027-03-28", "moved", TODAY)).toBe("/calendar?view=day&date=2027-03-28&notice=moved");
    expect(readNotice({ notice: "cancelled" })).toBe("cancelled");
    expect(readNotice({ notice: "<script>" })).toBeNull();
    expect(readNotice({ notice: "toString" })).toBeNull();
  });

  it("offers booking only for future slots, judged in UK time", () => {
    const now = new Date("2027-03-28T09:15:00Z"); // 10:15 BST on the spring clock-change Sunday
    expect(isFutureSlot("2027-03-28", "10:00", now)).toBe(false);
    expect(isFutureSlot("2027-03-28", "10:30", now)).toBe(true);
    expect(hasStarted("2027-03-28T09:00:00Z", now)).toBe(true);
    expect(hasStarted("2027-03-28T09:30:00Z", now)).toBe(false);
  });

  it("marks the half hour that is happening now, in UK time", () => {
    const now = new Date("2027-03-28T09:15:00Z"); // 10:15 BST on the spring clock-change Sunday
    expect(isCurrentSlot("2027-03-28", "10:00", now)).toBe(true);
    expect(isCurrentSlot("2027-03-28", "09:30", now)).toBe(false);
    expect(isCurrentSlot("2027-03-28", "10:30", now)).toBe(false);
    expect(isCurrentSlot("2027-03-27", "10:00", now)).toBe(false);
    expect(isCurrentSlot("2027-03-28", "10:00", new Date("2027-03-28T09:30:00Z"))).toBe(false);
  });

  it("steps a day in the day view and a week in the week view", () => {
    expect(stepDate("2027-03-28", "day", 1)).toBe("2027-03-29");
    expect(stepDate("2027-03-28", "week", -1)).toBe("2027-03-21");
  });

  it("lists Monday to Sunday for any day of the week", () => {
    expect(weekDates("2027-03-28")).toEqual([
      "2027-03-22",
      "2027-03-23",
      "2027-03-24",
      "2027-03-25",
      "2027-03-26",
      "2027-03-27",
      "2027-03-28",
    ]);
  });
});

describe("placing viewings", () => {
  it("shows 08:00 to 18:30 by default and widens for earlier or later viewings", () => {
    const slots = halfHourSlots([]);
    expect(slots[0]).toBe("08:00");
    expect(slots.at(-1)).toBe("18:30");
    expect(slots).toHaveLength(22);

    const wider = halfHourSlots([{ startsAt: "2027-01-12T07:00:00Z" }, { startsAt: "2027-01-12T20:30:00Z" }]);
    expect(wider[0]).toBe("07:00");
    expect(wider.at(-1)).toBe("20:30");
  });

  it("places viewings by UK date and time on both sides of the clock change", () => {
    const saturday = { id: "sat", startsAt: "2027-03-27T10:00:00Z" }; // 10:00 GMT
    const sunday = { id: "sun", startsAt: "2027-03-28T09:00:00Z" }; //   10:00 BST
    const cells = groupByCell([saturday, sunday]);
    expect(cells.get(cellKey("2027-03-27", "10:00"))?.map((v) => v.id)).toEqual(["sat"]);
    expect(cells.get(cellKey("2027-03-28", "10:00"))?.map((v) => v.id)).toEqual(["sun"]);
  });

  it("keeps a late-evening summer viewing on its UK date", () => {
    const cells = groupByCell([{ startsAt: "2027-07-01T22:30:00Z" }]); // 23:30 BST on 1 July
    expect([...cells.keys()]).toEqual([cellKey("2027-07-01", "23:30")]);
  });

  it("puts viewings of different agents at the same time in one cell", () => {
    const cells = groupByCell([
      { id: "a", startsAt: "2027-01-12T09:30:00Z" },
      { id: "b", startsAt: "2027-01-12T09:30:00Z" },
    ]);
    expect(cells.get(cellKey("2027-01-12", "09:30"))?.map((v) => v.id)).toEqual(["a", "b"]);
  });
});

describe("suggestion travel note", () => {
  const base: Suggestion = {
    agentId: AGENT,
    agentName: "Tom",
    startsAt: "2027-03-24T10:00:00Z",
    travelBefore: null,
    travelAfter: null,
    extraTravel: 0,
  };

  it("says when the agent has no other viewings that day", () => {
    expect(travelNote(base)).toBe("No other viewings that day");
  });

  it("names the travel on each side and what the viewing adds", () => {
    expect(travelNote({ ...base, travelBefore: 15, travelAfter: 35, extraTravel: 19 })).toBe(
      "15 min from the previous viewing, 35 min to the next viewing · adds 19 min of travel",
    );
    expect(travelNote({ ...base, travelAfter: 35, extraTravel: 35 })).toBe("35 min to the next viewing · adds 35 min of travel");
  });

  it("calls a neighbouring viewing at the same property no extra travel", () => {
    expect(travelNote({ ...base, travelBefore: 0 })).toBe("Same address as the previous viewing · no extra travel");
  });
});
