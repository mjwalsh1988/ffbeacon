import "server-only";
import { cookies, headers } from "next/headers";
import {
  ANALYTICS_CHOICE_COOKIE,
  analyticsStartsOn,
  parseAnalyticsChoice,
} from "@/lib/analytics-consent";

/**
 * How analytics stands for this request. Request-scoped reads with no network
 * round trip, like the edition cookie. `startsOn` is the answer with no choice
 * made; `on` is the answer with the reader's choice applied.
 */
export async function readAnalyticsState(): Promise<{ startsOn: boolean; on: boolean }> {
  const [requestHeaders, store] = await Promise.all([headers(), cookies()]);
  const startsOn = analyticsStartsOn(
    requestHeaders.get("x-vercel-ip-country"),
    requestHeaders.get("sec-gpc") === "1",
  );
  const choice = parseAnalyticsChoice(store.get(ANALYTICS_CHOICE_COOKIE)?.value);
  return { startsOn, on: choice ? choice === "on" : startsOn };
}
