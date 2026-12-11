"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { changedViewingIds, type ViewingVersion } from "@/lib/calendar/live-changes";

type Place = { left: number; top: number };

/** Where each shown viewing card sits on the page, by viewing id (hidden copies skipped). */
function cardPlaces(): Map<string, Place> {
  const places = new Map<string, Place>();
  for (const element of document.querySelectorAll<HTMLElement>("[data-viewing-id]")) {
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    places.set(element.dataset.viewingId!, { left: box.left + scrollX, top: box.top + scrollY });
  }
  return places;
}

/**
 * After a live refresh, marks the viewings someone else just booked, moved or
 * cancelled with `data-changed`; CSS (globals.css) fades a highlighter wash
 * out of them. A viewing that moved to another time on the same screen also
 * slides from its old place to its new one, so the eye can follow it.
 *
 * Display only: the calendar has already been rendered again from the server;
 * this remembers where each card was and animates the difference before the
 * browser paints (a "FLIP" animation). The calendar page gives this component a
 * new `key` when the dates, view or agent change, so moving around the
 * calendar marks and moves nothing. Renders nothing itself.
 */
export function LiveChanges({ versions }: { versions: ViewingVersion[] }) {
  const previous = useRef<Map<string, string> | null>(null);
  const places = useRef<Map<string, Place>>(new Map());

  // Layout effect: runs after the new calendar is in the page but before it is painted.
  useLayoutEffect(() => {
    const changed = changedViewingIds(previous.current, versions);
    previous.current = new Map(versions);
    const before = places.current;
    places.current = cardPlaces();
    if (changed.length === 0) return;

    for (const element of document.querySelectorAll("[data-changed]")) element.removeAttribute("data-changed");
    const slide = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const id of changed) {
      for (const element of document.querySelectorAll<HTMLElement>(`[data-viewing-id="${CSS.escape(id)}"]`)) {
        void element.offsetWidth; // restart the animation if this card was marked before
        element.setAttribute("data-changed", "");

        const from = before.get(id);
        const to = places.current.get(id);
        if (!slide || !from || !to) continue;
        const dx = from.left - to.left;
        const dy = from.top - to.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        element.style.zIndex = "10"; // above the other cards while it travels
        element
          .animate(
            [
              { transform: `translate(${dx}px, ${dy}px)`, boxShadow: "var(--shadow-float)" },
              { transform: "none", boxShadow: "var(--shadow-float)", offset: 0.85 },
              { transform: "none" },
            ],
            { duration: 700, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          )
          .finished.then(
            () => element.style.removeProperty("z-index"),
            () => element.style.removeProperty("z-index"),
          );
      }
    }
  }, [versions]);

  // Keep the remembered places right when the page is resized between refreshes.
  useEffect(() => {
    const remember = () => {
      places.current = cardPlaces();
    };
    addEventListener("resize", remember);
    return () => removeEventListener("resize", remember);
  }, []);

  return null;
}
