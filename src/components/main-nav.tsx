"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarDays, History, House } from "lucide-react";
import { AgentDot } from "@/components/calendar/viewing-card";
import type { AppRole } from "@/lib/auth/current-user";
import { cn } from "@/lib/utils";

/** Each role's sections. Only admins have more than one; the others see where they are. */
const LINKS = {
  admin: [
    { href: "/calendar", label: "Calendar", icon: CalendarDays },
    { href: "/audit", label: "Audit log", icon: History },
  ],
  agent: [{ href: "/calendar", label: "Calendar", icon: CalendarDays }],
  landlord: [{ href: "/viewings", label: "Viewings", icon: House }],
} as const;

const itemClass =
  "flex items-center gap-2.5 whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-sidebar-ring/60 md:h-9 md:rounded-lg md:px-2.5";

/**
 * The user's sections: a list down the sidebar on wide screens, tabs in the
 * top bar on phones. The current section is marked for screen readers too.
 */
export function MainNav({ role }: { role: AppRole }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex h-full shrink-0 items-stretch gap-4 sm:gap-6 md:h-auto md:flex-col md:gap-0.5">
      <p className="hidden px-2.5 pb-1.5 text-xs font-medium text-sidebar-foreground/50 md:block">Workspace</p>
      {LINKS[role].map(({ href, label, icon: Icon }) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              itemClass,
              "border-b-2 pt-0.5 text-sm md:border-b-0 md:pt-0 md:font-medium",
              current
                ? "border-mark text-sidebar-foreground md:bg-sidebar-primary md:text-sidebar-primary-foreground"
                : "border-transparent text-sidebar-foreground/70 hover:text-sidebar-foreground md:hover:bg-sidebar-accent",
            )}
          >
            <Icon aria-hidden="true" className="hidden size-4 md:block" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Admins: the agency's agents in their calendar colours, each a shortcut to
 * that agent's calendar. Wide screens only; phones use the calendar's filter.
 */
export function AgentNav({ agents }: { agents: { id: string; fullName: string; mark: string }[] }) {
  const pathname = usePathname();
  const agentParam = useSearchParams().get("agent");
  const selected = pathname === "/calendar" ? agentParam : null;

  return (
    <nav aria-label="Diaries by person" className="hidden flex-col gap-0.5 md:flex">
      <p className="px-2.5 pb-1.5 text-xs font-medium text-sidebar-foreground/50">Diaries</p>
      {agents.map((agent) => {
        const current = selected === agent.id;
        return (
          <Link
            key={agent.id}
            href={`/calendar?agent=${agent.id}`}
            aria-current={current ? "page" : undefined}
            className={cn(
              itemClass,
              "text-sm",
              current ? "bg-sidebar-accent text-sidebar-foreground" : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
            )}
          >
            <span className="flex size-4 items-center justify-center">
              <AgentDot style={agent.mark} />
            </span>
            <span className="truncate">{agent.fullName}</span>
          </Link>
        );
      })}
    </nav>
  );
}
