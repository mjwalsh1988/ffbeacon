import type { NextRequest, NextResponse } from "next/server";
import {
  ANALYTICS_CHOICE_COOKIE,
  ANALYTICS_CHOICE_MAX_AGE,
  parseAnalyticsChoice,
} from "@/lib/analytics-consent";

function isPageLoad(request: NextRequest): boolean {
  const dest = request.headers.get("sec-fetch-dest");
  if (dest !== null) return dest === "document";
  // Safari before 16.4 does not send that header. Only a page load asks for HTML.
  return request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
}

/**
 * Send the reader's analytics choice back with each page load, for one year.
 *
 * Safari drops a cookie written by a script after seven days, which would turn
 * analytics back on for a reader who had turned it off. It keeps one the server
 * sets. Page loads only: the answer to a background request can arrive after
 * the reader changes the switch, and would put the old choice back.
 */
export function keepAnalyticsChoice(request: NextRequest, response: NextResponse): NextResponse {
  if (!isPageLoad(request)) return response;
  const choice = parseAnalyticsChoice(request.cookies.get(ANALYTICS_CHOICE_COOKIE)?.value);
  if (choice) {
    response.cookies.set(ANALYTICS_CHOICE_COOKIE, choice, {
      path: "/",
      maxAge: ANALYTICS_CHOICE_MAX_AGE,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
  }
  return response;
}
