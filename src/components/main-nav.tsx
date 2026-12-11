"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/calendar", label: "Calendar" },
  { href: "/audit", label: "Audit log" },
] as const;

/** The admin's tabs in the header. The current section is underlined and marked for screen readers. */
export function MainNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex h-full shrink-0 items-stretch gap-4 sm:gap-7">
      {LINKS.map(({ href, label }) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex items-center border-b-2 pt-0.5 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              current ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
