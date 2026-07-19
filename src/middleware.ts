import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-const";

/**
 * Edge guard: unauthenticated users are redirected to /login for app pages,
 * and API routes return 401. (Full session validation happens server-side in
 * `getSession()`; this filter only checks cookie presence/shape.)
 */

const PUBLIC_PAGE_PATHS = new Set(["/login"]);
const PUBLIC_API_PATHS = new Set(["/api/health", "/api/auth/login"]);

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api");
  const isPublic = isApi
    ? PUBLIC_API_PATHS.has(pathname)
    : PUBLIC_PAGE_PATHS.has(pathname);

  const cookie = req.cookies.get(SESSION_COOKIE)?.value ?? "";
  const authed = cookie.includes(".") && cookie.length > 40;

  if (authed && pathname === "/login") {
    return NextResponse.redirect(new URL("/", req.url));
  }

  if (!authed && !isPublic) {
    if (isApi) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Run on everything except Next internals and static assets.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
