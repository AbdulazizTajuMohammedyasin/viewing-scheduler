/**
 * Name of the login session cookie, shared by the browser and the server.
 *
 * @supabase/ssr names the cookie after the Supabase address by default. The
 * browser talks to http://localhost:8000 and the server inside Docker to
 * http://api-gw:8000, so the defaults would differ and the server would not see
 * the browser's session. A fixed name avoids that.
 */
export const AUTH_COOKIE_NAME = "vs-auth";
