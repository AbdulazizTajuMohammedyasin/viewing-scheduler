"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSupabaseConfig } from "@/components/supabase-config-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type Connection = "connecting" | "live" | "offline";

// While a navigation the user started is loading, live refreshes wait.
// router.refresh() during a navigation replaces it: with changes arriving
// every few hundred milliseconds (colleagues booking), a click on "Next week"
// could be lost entirely. Reproduced with a slowed-down navigation: lost 4 out
// of 4 times with live events, never without (see D-028).
let navigationPending = false;
let navigationFallback: ReturnType<typeof setTimeout> | undefined;
const navigationEndedListeners = new Set<() => void>();

function endNavigation() {
  clearTimeout(navigationFallback);
  if (!navigationPending) return;
  navigationPending = false;
  for (const listener of navigationEndedListeners) listener();
}

/**
 * Call before navigating from code (router.push). Link clicks are noticed
 * automatically. If the new page never arrives, live refreshes resume after 10 s.
 */
export function markNavigationStarted() {
  navigationPending = true;
  clearTimeout(navigationFallback);
  navigationFallback = setTimeout(endNavigation, 10_000);
}

/** A plain left click on a link to another address in this app. */
function isAppNavigation(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self")) return false;
  const url = new URL(link.href);
  return url.origin === location.origin && url.pathname + url.search !== location.pathname + location.search;
}

/**
 * Keeps a server-rendered page up to date. It listens to new and changed viewings
 * through Supabase Realtime with the user's own login; Realtime only sends
 * changes this user may read (the database's row-level security decides,
 * as for every other read). On a change, the page is rendered again on the
 * server with fresh data (router.refresh), so the browser never builds the
 * calendar from the change itself. After a dropped connection comes back,
 * it refreshes once too, to catch anything missed in between.
 *
 * Refreshes wait while a navigation is loading, and one refresh follows once
 * the new page is shown if changes arrived meanwhile.
 */
export function LiveRefresh() {
  const config = useSupabaseConfig();
  const router = useRouter();
  const [connection, setConnection] = useState<Connection>("connecting");
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const missedChange = useRef(false);
  const refreshAfterNavigation = useRef(() => {});

  // Link clicks start a navigation.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (isAppNavigation(event)) markNavigationStarted();
    };
    const onEnded = () => refreshAfterNavigation.current();
    document.addEventListener("click", onClick);
    navigationEndedListeners.add(onEnded);
    return () => {
      document.removeEventListener("click", onClick);
      navigationEndedListeners.delete(onEnded);
    };
  }, []);

  // A new address means the navigation has arrived.
  useEffect(() => {
    endNavigation();
  }, [pathname, search]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient(config);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasLive = false;
    let stopped = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    // Several changes in a row (e.g. a move) cause one refresh.
    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (navigationPending) {
          missedChange.current = true; // refresh once the new page is shown
          return;
        }
        router.refresh();
      }, 250);
    };
    refreshAfterNavigation.current = () => {
      if (!missedChange.current) return;
      missedChange.current = false;
      refreshSoon();
    };

    void (async () => {
      // Join with the user's login. The session comes from the sign-in cookie;
      // without this, the first join can happen before it is loaded, and
      // Realtime then treats the browser as anonymous (no data, only "401" notices).
      await supabase.realtime.setAuth();
      if (stopped) return;
      // Inserts and updates only. Realtime cannot check a deleted row against
      // row-level security, so it sends deletes (with only the row's id) to every
      // subscriber; the app never deletes viewings (cancelling is an update), so
      // it does not listen for them.
      const onChange = (change: { errors?: string[] | null }) => {
        // Changes the user may not read never arrive; error notices carry no data.
        if (!change.errors?.length) refreshSoon();
      };
      channel = supabase
        .channel("viewings-live")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "viewings" }, onChange)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "viewings" }, onChange)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            if (wasLive) refreshSoon();
            wasLive = true;
            setConnection("live");
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setConnection("offline");
          }
        });
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [config, router]);

  const label = { connecting: "Connecting…", live: "Live", offline: "Offline: reload to update" }[connection];
  return (
    <p
      data-live={connection}
      className={cn(
        "flex h-7 shrink-0 items-center gap-2 rounded-full border bg-card px-3 text-xs font-medium shadow-soft",
        connection === "live" ? "text-emerald-700" : connection === "offline" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      <span aria-hidden className="relative flex size-2">
        {connection === "live" && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/60 motion-reduce:hidden" />
        )}
        <span
          className={cn(
            "relative inline-flex size-2 rounded-full",
            connection === "live" ? "bg-emerald-500" : connection === "offline" ? "bg-destructive" : "bg-muted-foreground/40",
          )}
        />
      </span>
      {label}
    </p>
  );
}
