import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { agentMarks } from "@/components/calendar/viewing-card";
import { AgentNav, MainNav } from "@/components/main-nav";
import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth/current-user";
import { visibleAgents } from "@/lib/data/viewings";

const ROLE_LABEL = { admin: "Agency admin", agent: "Agent", landlord: "Landlord" } as const;

/** "Priya Shah" → "PS". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/**
 * Frame for every signed-in page: agency, user, role, the user's sections and
 * sign out, on a dark (ink) panel. One element serves both layouts: a sidebar
 * on wide screens and a bar across the top on phones, so each piece of text
 * appears once. Admins also get their agents, in their calendar colours, as
 * shortcuts to each agent's calendar (the same list RLS gives the calendar).
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const agents = user.role === "admin" ? await visibleAgents() : [];
  const marks = agentMarks(agents.map((a) => a.id));

  return (
    <div className="flex min-h-full flex-1 flex-col md:pl-64">
      <header className="sticky top-0 z-30 bg-sidebar text-sidebar-foreground md:fixed md:inset-y-0 md:left-0 md:w-64 md:border-r md:border-sidebar-border">
        <div className="flex h-15 items-center gap-3 px-4 sm:gap-6 sm:px-6 md:h-full md:flex-col md:items-stretch md:gap-6 md:px-3 md:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 md:rounded-xl md:border md:border-sidebar-border md:bg-sidebar-accent md:p-2">
            <span
              aria-hidden="true"
              className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-mark font-heading text-[15px] text-mark-foreground sm:flex md:size-9 md:text-base md:shadow-[0_0_0_4px_rgb(228_242_34/0.12)]"
            >
              {user.agencyName.charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[0.9375rem] leading-tight font-semibold tracking-tight md:text-sm">{user.agencyName}</p>
              <p className="truncate text-xs text-sidebar-foreground/60">
                {user.fullName} · {ROLE_LABEL[user.role]}
              </p>
            </div>
          </div>

          <MainNav role={user.role} />

          {agents.length > 0 && (
            <Suspense>
              <AgentNav agents={agents.map((a) => ({ ...a, mark: marks[a.id] }))} />
            </Suspense>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-2.5 md:mt-auto md:ml-0 md:border-t md:border-sidebar-border md:px-1.5 md:pt-3">
            <span
              aria-hidden="true"
              className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-mark text-[11px] font-semibold text-mark-foreground md:flex"
            >
              {initials(user.fullName)}
            </span>
            <div className="hidden min-w-0 flex-1 md:block">
              <p className="truncate text-sm font-semibold">{user.fullName.split(" ")[0]}</p>
              <p className="truncate text-xs text-sidebar-foreground/60">{ROLE_LABEL[user.role]}</p>
            </div>
            <form action={logout}>
              <button
                type="submit"
                className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[0.8rem] font-medium text-sidebar-foreground/75 transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-mark/60 md:size-9 md:justify-center md:px-0"
                title="Sign out"
              >
                <LogOut aria-hidden="true" className="hidden size-4 md:block" />
                <span className="md:sr-only">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-6 sm:px-8 sm:py-8 lg:px-10">{children}</main>
    </div>
  );
}
