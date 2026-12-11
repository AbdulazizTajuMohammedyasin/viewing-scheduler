import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MainNav } from "@/components/main-nav";
import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth/current-user";

const ROLE_LABEL = { admin: "Agency admin", agent: "Agent", landlord: "Landlord" } as const;

/**
 * Frame for every signed-in page: agency, user, role, the user's sections and
 * sign out. One element serves both layouts: a sidebar on wide screens and a
 * bar across the top on phones, so each piece of text appears once.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  return (
    <div className="flex min-h-full flex-1 flex-col md:pl-64">
      <header className="sticky top-0 z-30 border-b bg-card/85 backdrop-blur-md md:fixed md:inset-y-0 md:left-0 md:w-64 md:border-r md:border-b-0 md:bg-card">
        <div className="flex h-15 items-center gap-3 px-4 sm:gap-6 sm:px-6 md:h-full md:flex-col md:items-stretch md:gap-7 md:px-3 md:py-4">
          <div className="flex min-w-0 items-center gap-2.5 md:px-2 md:pt-1">
            <span
              aria-hidden="true"
              className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-mark font-heading text-[15px] text-mark-foreground sm:flex"
            >
              {user.agencyName.charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[0.9375rem] leading-tight font-semibold tracking-tight">{user.agencyName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {user.fullName} · {ROLE_LABEL[user.role]}
              </p>
            </div>
          </div>
          <MainNav role={user.role} />
          <form action={logout} className="ml-auto shrink-0 md:mt-auto md:ml-0 md:border-t md:pt-3">
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="-mr-2 text-muted-foreground sm:mr-0 md:h-9 md:w-full md:justify-start md:gap-2.5 md:px-2.5 md:text-sm"
            >
              <LogOut className="hidden md:block" aria-hidden="true" />
              Sign out
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-6 sm:px-8 sm:py-8 lg:px-10">{children}</main>
    </div>
  );
}
