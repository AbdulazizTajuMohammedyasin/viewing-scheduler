import { describe, expect, it } from "vitest";
import { changedViewingIds, viewingVersions } from "@/lib/calendar/live-changes";
import type { ViewingSummary } from "@/lib/data/viewings";

const viewing = (id: string, changes: Partial<ViewingSummary> = {}): ViewingSummary => ({
  id,
  startsAt: "2027-01-20T10:00:00Z",
  endsAt: "2027-01-20T10:30:00Z",
  status: "scheduled",
  agentId: "agent-1",
  propertyAddress: "27 Millpond Street",
  propertyPostcode: "E3 4QP",
  agentName: "Tom Fletcher",
  applicantName: "Ella Morgan",
  ...changes,
});

describe("live changes", () => {
  const before = new Map(viewingVersions([viewing("a"), viewing("b"), viewing("c")]));

  it("marks nothing on the first render", () => {
    expect(changedViewingIds(null, viewingVersions([viewing("a")]))).toEqual([]);
  });

  it("marks nothing when nothing changed", () => {
    expect(changedViewingIds(before, viewingVersions([viewing("a"), viewing("b"), viewing("c")]))).toEqual([]);
  });

  it("marks new, moved, reassigned and cancelled viewings", () => {
    const after = viewingVersions([
      viewing("a", { startsAt: "2027-01-20T14:00:00Z", endsAt: "2027-01-20T14:30:00Z" }),
      viewing("b", { agentId: "agent-2" }),
      viewing("c", { status: "cancelled" }),
      viewing("d"),
    ]);
    expect(changedViewingIds(before, after)).toEqual(["a", "b", "c", "d"]);
  });

  it("does not mark a viewing for changes the calendar does not show", () => {
    expect(changedViewingIds(before, viewingVersions([viewing("a", { propertyPostcode: "E3 4QQ" })]))).toEqual([]);
  });
});
