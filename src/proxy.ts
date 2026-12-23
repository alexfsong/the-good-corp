import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * A quick redirect based on whether a session cookie exists. It isn't a security
 * check: every page and action verifies the session itself.
 */
export function proxy(request: NextRequest) {
  const signedIn = getSessionCookie(request) !== null;
  const onLanding = request.nextUrl.pathname === "/";
  if (onLanding && signedIn) return NextResponse.redirect(new URL("/games", request.url));
  if (!onLanding && !signedIn) return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/", "/games", "/markets", "/friends", "/leaderboard", "/you", "/u/:path*"],
};
