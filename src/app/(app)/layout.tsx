import { Button } from "@/components/ui/button";
import { MainNav } from "@/components/main-nav";
import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth/current-user";

const ROLE_LABEL = { admin: "Agency admin", agent: "Agent", landlord: "Landlord" } as const;

/** Header for every signed-in page: agency, user, role, (admins) the audit log, and sign out. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-15 w-full max-w-7xl items-center gap-4 px-4 sm:gap-10 sm:px-8">
          <div className="min-w-0">
            <p className="truncate text-[1.0625rem] leading-tight">{user.agencyName}</p>
            <p className="truncate text-xs text-muted-foreground">
              {user.fullName} · {ROLE_LABEL[user.role]}
            </p>
          </div>
          {user.role === "admin" && <MainNav />}
          <form action={logout} className="ml-auto shrink-0">
            <Button type="submit" variant="ghost" size="sm" className="-mr-2 sm:mr-0">
              Sign out
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-9">{children}</main>
    </div>
  );
}
