import { NextRequest, NextResponse } from "next/server";

const AUTH_COOKIE = "sc_session";
/** Set by the browser after online or offline login so floor ops work with no Wi‑Fi. */
const OFFLINE_AUTH_COOKIE = "sc_offline_session";

const PUBLIC = ["/login"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/api/") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const authed = Boolean(
    req.cookies.get(AUTH_COOKIE)?.value || req.cookies.get(OFFLINE_AUTH_COOKIE)?.value,
  );

  if (pathname === "/login") {
    if (authed) return NextResponse.redirect(new URL("/", req.url));
    return NextResponse.next();
  }

  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();

  if (!authed) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Auth gate only for app pages — skip APIs, static files, and common assets
     * so Edge middleware CPU stays low.
     */
    "/((?!_next/static|_next/image|api|favicon.ico|sw.js|manifest.webmanifest|.*\\..*).*)",
  ],
};
