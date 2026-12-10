"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSupabaseConfig } from "@/components/supabase-config-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type Connection = "connecting" | "live" | "offline";

/**
 * Keeps a server-rendered page up to date. It listens to new and changed viewings
 * through Supabase Realtime with the user's own login; Realtime only sends
 * changes this user may read (the database's row-level security decides,
 * as for every other read). On a change, the page is rendered again on the
 * server with fresh data (router.refresh), so the browser never builds the
 * calendar from the change itself. After a dropped connection comes back,
 * it refreshes once too, to catch anything missed in between.
 */
export function LiveRefresh() {
  const config = useSupabaseConfig();
  const router = useRouter();
  const [connection, setConnection] = useState<Connection>("connecting");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient(config);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasLive = false;
    let stopped = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    // Several changes in a row (e.g. a move) cause one refresh.
    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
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
    <p data-live={connection} className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          connection === "live" ? "bg-emerald-500" : connection === "offline" ? "bg-destructive" : "bg-muted-foreground/40",
        )}
      />
      {label}
    </p>
  );
}
