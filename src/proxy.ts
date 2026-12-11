import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME } from "@/lib/supabase/auth-cookie";

/**
 * Runs before every page request:
 * - refreshes the login session if its token has expired (and writes the new
 *   cookie), so pages always see a valid session;
 * - sends visitors without a session to /login.
 *
 * Which role may open which page is checked by the pages themselves (see
 * src/lib/auth/current-user.ts); what data anyone can read or change is
 * decided by the database.
 */
export async function proxy(request: NextRequest) {
  // Applicant pages (/v/<token>) are for people without a login; the token in
  // the link is checked by the database on every call. The token is in the
  // URL, so the browser is told not to pass the URL on to other sites
  // (Referer header) and search engines not to index it.
  if (request.nextUrl.pathname.startsWith("/v/")) {
    const response = NextResponse.next({ request });
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set.");

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Asks Supabase Auth, so a forged or expired cookie does not count as a login.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // The home page (/) and /login are open to visitors without a login.
  if (!user && request.nextUrl.pathname !== "/login" && request.nextUrl.pathname !== "/") {
    const redirect = NextResponse.redirect(new URL("/login", request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  // Everything except Next.js's static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
