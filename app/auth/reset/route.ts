import { NextResponse, type NextRequest } from "next/server";
import {
  RESET_COOKIE_PATH,
  RESET_TOKEN_COOKIE,
  RESET_TOKEN_COOKIE_MAX_AGE_SECONDS,
  RESET_TOKEN_PATTERN,
  RESET_VERIFIED_COOKIE,
} from "@/lib/password-reset";

/**
 * Where the link in the reset password email lands. See lib/password-reset.ts
 * for the whole flow.
 *
 * It moves the token from the address into an httpOnly cookie and sends the
 * browser to /reset-password. It never spends the token: a mail scanner that
 * follows the link gets a cookie it will never use, and the person's link
 * still works.
 *
 * Only a page navigation is answered with a cookie. Another site can point an
 * image or a script request at this address to plant a token of its own
 * choosing in a reader's browser, or to overwrite the real one while a reset
 * is under way; browsers label those requests, and they get no cookie. A
 * crafted link someone is talked into following is a navigation and cannot be
 * told apart here, which is why the reset page names the account afterwards.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token_hash") ?? "";
  const destination = new URL(RESET_COOKIE_PATH, request.nextUrl.origin);
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  // Absent on old browsers and on a few mail apps, so absent is let through.
  const fetchMode = request.headers.get("sec-fetch-mode");
  if (fetchMode !== null && fetchMode !== "navigate") return response;

  // A fresh link always starts over, so a marker from an earlier reset in
  // this browser cannot be carried into this one.
  response.cookies.set(RESET_VERIFIED_COOKIE, "", {
    path: RESET_COOKIE_PATH,
    maxAge: 0,
  });

  if (RESET_TOKEN_PATTERN.test(token)) {
    response.cookies.set(RESET_TOKEN_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: RESET_COOKIE_PATH,
      maxAge: RESET_TOKEN_COOKIE_MAX_AGE_SECONDS,
    });
  } else {
    // Nothing usable in the link. The page says so in words.
    response.cookies.set(RESET_TOKEN_COOKIE, "", {
      path: RESET_COOKIE_PATH,
      maxAge: 0,
    });
  }
  return response;
}
