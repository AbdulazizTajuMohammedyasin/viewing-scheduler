import { describe, expect, it } from "vitest";
import {
  addDays,
  clockChangeBetween,
  formatDateKey,
  formatUkTime,
  parseDateKey,
  parseHalfHour,
  startOfWeek,
  ukDateKey,
  ukDayRange,
  ukInstant,
  ukMidnight,
  ukOffsetMinutes,
  weekdayIndex,
} from "@/lib/time/uk-time";

// UK clock changes in 2027: forward on Sun 28 March, back on Sun 31 October,
// both at 01:00 UTC.
const SPRING = "2027-03-28";
const AUTUMN = "2027-10-31";
const HOUR = 3_600_000;

const hours = ({ from, to }: { from: Date; to: Date }) => (to.getTime() - from.getTime()) / HOUR;

describe("UK midnight and day length", () => {
  it("starts a winter day at 00:00 UTC and a summer day at 23:00 UTC the day before", () => {
    expect(ukMidnight("2027-01-11").toISOString()).toBe("2027-01-11T00:00:00.000Z");
    expect(ukMidnight("2027-07-12").toISOString()).toBe("2027-07-11T23:00:00.000Z");
  });

  it("gives the spring clock-change day 23 hours and the autumn one 25", () => {
    expect(ukMidnight(SPRING).toISOString()).toBe("2027-03-28T00:00:00.000Z");
    expect(ukMidnight(addDays(SPRING, 1)).toISOString()).toBe("2027-03-28T23:00:00.000Z");
    expect(hours(ukDayRange(SPRING))).toBe(23);

    expect(ukMidnight(AUTUMN).toISOString()).toBe("2027-10-30T23:00:00.000Z");
    expect(ukMidnight(addDays(AUTUMN, 1)).toISOString()).toBe("2027-11-01T00:00:00.000Z");
    expect(hours(ukDayRange(AUTUMN))).toBe(25);

    expect(hours(ukDayRange("2027-03-27"))).toBe(24);
    expect(hours(ukDayRange("2027-11-01"))).toBe(24);
  });

  it("makes the weeks containing a clock change 167 and 169 hours long", () => {
    expect(hours(ukDayRange(startOfWeek(SPRING), 7))).toBe(167);
    expect(hours(ukDayRange(startOfWeek(AUTUMN), 7))).toBe(169);
    expect(hours(ukDayRange(startOfWeek("2027-06-16"), 7))).toBe(168);
  });

  it("reads the UK offset at the exact moment of each change", () => {
    expect(ukOffsetMinutes(new Date("2027-03-28T00:59:59Z"))).toBe(0);
    expect(ukOffsetMinutes(new Date("2027-03-28T01:00:00Z"))).toBe(60);
    expect(ukOffsetMinutes(new Date("2027-10-31T00:59:59Z"))).toBe(60);
    expect(ukOffsetMinutes(new Date("2027-10-31T01:00:00Z"))).toBe(0);
  });
});

describe("UK date and time of an instant", () => {
  it("shows the same UTC time as different UK times either side of a change", () => {
    expect(formatUkTime("2027-03-27T09:30:00Z")).toBe("09:30");
    expect(formatUkTime("2027-03-28T09:30:00Z")).toBe("10:30");
    expect(formatUkTime("2027-10-30T09:30:00Z")).toBe("10:30");
    expect(formatUkTime("2027-10-31T09:30:00Z")).toBe("09:30");
  });

  it("puts a viewing just after UK midnight in summer on the next UK date", () => {
    expect(ukDateKey("2027-06-30T23:30:00Z")).toBe("2027-07-01");
    expect(ukDateKey("2027-12-31T23:30:00Z")).toBe("2027-12-31");
  });

  it("turns a UK date and time from a form into the right instant on both sides of a change", () => {
    expect(ukInstant("2027-03-27", "10:00").toISOString()).toBe("2027-03-27T10:00:00.000Z");
    expect(ukInstant("2027-03-28", "10:00").toISOString()).toBe("2027-03-28T09:00:00.000Z");
    expect(ukInstant("2027-10-30", "10:00").toISOString()).toBe("2027-10-30T09:00:00.000Z");
    expect(ukInstant("2027-10-31", "10:00").toISOString()).toBe("2027-10-31T10:00:00.000Z");
    expect(ukInstant("2027-07-01", "00:30").toISOString()).toBe("2027-06-30T23:30:00.000Z");
    // Round trip: the instant reads back as the same UK date and time.
    for (const [date, time] of [["2027-03-28", "17:30"], ["2027-10-31", "08:00"], ["2027-01-12", "09:30"]]) {
      const instant = ukInstant(date, time);
      expect([ukDateKey(instant), formatUkTime(instant)]).toEqual([date, time]);
    }
  });

  it("accepts only half-hour times from a form", () => {
    expect(parseHalfHour("09:30")).toBe("09:30");
    expect(parseHalfHour("23:00")).toBe("23:00");
    expect(parseHalfHour("09:15")).toBeNull();
    expect(parseHalfHour("24:00")).toBeNull();
    expect(parseHalfHour("9:30")).toBeNull();
    expect(parseHalfHour(null)).toBeNull();
  });

  it("does not depend on the computer's own time zone", () => {
    // Explicit instants and Intl with a fixed zone: the result must equal the UK answer
    // whatever process.env.TZ the tests run under.
    expect(ukDateKey(new Date(Date.UTC(2027, 5, 30, 23, 30)))).toBe("2027-07-01");
  });
});

describe("calendar dates", () => {
  it("starts weeks on Monday", () => {
    expect(startOfWeek("2027-03-28")).toBe("2027-03-22"); // Sunday → Monday before
    expect(startOfWeek("2027-03-22")).toBe("2027-03-22"); // Monday → itself
    expect(startOfWeek("2027-01-01")).toBe("2026-12-28"); // across a year
    expect(weekdayIndex("2027-03-28")).toBe(6);
  });

  it("adds days across month, year and clock-change boundaries", () => {
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("accepts only real dates from the URL", () => {
    expect(parseDateKey("2027-03-28")).toBe("2027-03-28");
    expect(parseDateKey("2027-02-30")).toBeNull();
    expect(parseDateKey("2027-3-28")).toBeNull();
    expect(parseDateKey("tomorrow")).toBeNull();
    expect(parseDateKey(undefined)).toBeNull();
  });

  it("formats dates without shifting them", () => {
    expect(formatDateKey(SPRING)).toBe("Sun 28 Mar");
    expect(formatDateKey(SPRING, "long")).toBe("Sunday 28 March 2027");
    expect(formatDateKey("2027-01-01", "dayMonthYear")).toBe("1 Jan 2027");
  });

  it("finds the clock change in a week, and none in an ordinary week", () => {
    expect(clockChangeBetween(startOfWeek(SPRING), 7)).toEqual({ date: SPRING, direction: "forward" });
    expect(clockChangeBetween(startOfWeek(AUTUMN), 7)).toEqual({ date: AUTUMN, direction: "back" });
    expect(clockChangeBetween(startOfWeek("2027-06-16"), 7)).toBeNull();
  });
});
