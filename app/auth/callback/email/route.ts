import { NextResponse, type NextRequest } from "next/server";
import {
  EMAIL_LINK_COOKIE,
  EMAIL_LINK_COOKIE_MAX_AGE_SECONDS,
  EMAIL_LINK_NEXT_COOKIE,
  EMAIL_LINK_PAGE_PATH,
  emailLinkNext,
  encodeEmailLink,
} from "@/lib/auth/email-link";

/**
 * Where the link in the sign-in and confirm-your-email messages lands. See
 * lib/auth/email-link.ts for the whole flow.
 *
 * It moves the token from the address into an httpOnly cookie and never spends
 * it. Only a page navigation is answered with a cookie, so another site cannot
 * plant one with an image or script request (the same rule as /auth/reset).
 */
export async function GET(request: NextRequest) {
  const { searchParams, search, origin } = request.nextUrl;
  const response = NextResponse.redirect(new URL(EMAIL_LINK_PAGE_PATH, origin), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  // Absent on old browsers and on a few mail apps, so absent is let through.
  const fetchMode = request.headers.get("sec-fetch-mode");
  if (fetchMode !== null && fetchMode !== "navigate") return response;

  const link = encodeEmailLink(searchParams.get("token_hash"), searchParams.get("type"));
  const next = link ? emailLinkNext(search) : null;

  // A fresh link always starts over: whatever it does not carry is cleared.
  for (const [name, value] of [
    [EMAIL_LINK_COOKIE, link],
    [EMAIL_LINK_NEXT_COOKIE, next],
  ] as const) {
    response.cookies.set(name, value ?? "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: EMAIL_LINK_PAGE_PATH,
      maxAge: value ? EMAIL_LINK_COOKIE_MAX_AGE_SECONDS : 0,
    });
  }
  return response;
}
