"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, History, House } from "lucide-react";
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

/**
 * The user's sections: a list down the sidebar on wide screens, tabs in the
 * top bar on phones. The current section is marked for screen readers too.
 */
export function MainNav({ role }: { role: AppRole }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex h-full shrink-0 items-stretch gap-4 sm:gap-6 md:h-auto md:flex-col md:gap-0.5">
      <p className="hidden px-2.5 pb-1.5 text-xs font-medium text-muted-foreground/80 md:block">Workspace</p>
      {LINKS[role].map(({ href, label, icon: Icon }) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 border-b-2 pt-0.5 text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              "md:h-9 md:rounded-lg md:border-b-0 md:px-2.5 md:pt-0 md:font-medium",
              current
                ? "border-foreground text-foreground md:bg-foreground md:text-background"
                : "border-transparent text-muted-foreground hover:text-foreground md:hover:bg-muted",
            )}
          >
            <Icon aria-hidden="true" className={cn("hidden size-4 md:block", current && "md:text-mark")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
