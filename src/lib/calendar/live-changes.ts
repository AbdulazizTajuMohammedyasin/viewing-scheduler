import type { ViewingSummary } from "@/lib/data/viewings";

/** A viewing's id and a string that changes whenever what the calendar shows about it changes. */
export type ViewingVersion = readonly [id: string, version: string];

export function viewingVersions(viewings: readonly ViewingSummary[]): ViewingVersion[] {
  return viewings.map((v) => [v.id, [v.startsAt, v.agentId, v.status, v.applicantName ?? ""].join("|")]);
}

/**
 * Viewings that are new or different since the previous render. Nothing on the
 * first render (`previous` is null), so opening a page does not mark everything.
 */
export function changedViewingIds(
  previous: ReadonlyMap<string, string> | null,
  next: readonly ViewingVersion[],
): string[] {
  if (!previous) return [];
  return next.filter(([id, version]) => previous.get(id) !== version).map(([id]) => id);
}
