"use client";

import { useEffect, useRef } from "react";
import { changedViewingIds, type ViewingVersion } from "@/lib/calendar/live-changes";

/**
 * After a live refresh, marks the viewings someone else just booked, moved or
 * cancelled with `data-changed`; CSS (globals.css) fades a highlighter wash
 * out of them. The calendar page gives this component a new `key` when the
 * dates, view or agent change, so moving around the calendar marks nothing.
 * Renders nothing itself.
 */
export function LiveChanges({ versions }: { versions: ViewingVersion[] }) {
  const previous = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    const changed = changedViewingIds(previous.current, versions);
    previous.current = new Map(versions);
    if (changed.length === 0) return;

    for (const element of document.querySelectorAll("[data-changed]")) element.removeAttribute("data-changed");
    for (const id of changed) {
      for (const element of document.querySelectorAll<HTMLElement>(`[data-viewing-id="${CSS.escape(id)}"]`)) {
        void element.offsetWidth; // restart the animation if this card was marked before
        element.setAttribute("data-changed", "");
      }
    }
  }, [versions]);

  return null;
}
