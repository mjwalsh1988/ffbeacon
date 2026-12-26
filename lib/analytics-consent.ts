/**
 * Whether Google Analytics may run in this browser, and the reader's own choice.
 *
 * WHO STARTS OFF. A reader in the EEA, the United Kingdom or Switzerland, a
 * reader whose country is not known, and a reader whose browser sends the
 * Global Privacy Control signal. Everyone else starts on. A choice made with
 * the control in the footer (components/analytics-control) beats all of that.
 *
 * OFF MEANS NOTHING IS SENT. Google's library is not loaded, no cookie is set
 * and Google's own off switch is on, so there is no cookieless ping either.
 *
 * ONE ANSWER, IN ONE PLACE. `window.ffAnalyticsOn()` is written into the inline
 * script in <head> (components/google-analytics.tsx), ahead of every Google
 * command, and reads the choice cookie each time it is asked. Everything in the
 * browser asks it, so a change in one tab holds in the others. A browser that keeps no
 * cookie is still turned off for the page that is open: window.ffAnalyticsHeldOff is
 * read first.
 *
 * The country is the one Vercel puts on the request (x-vercel-ip-country), read
 * in lib/analytics-consent-server.ts. No country is stored.
 */

export const ANALYTICS_CHOICE_COOKIE = "ffb-analytics";

/** One year. Middleware renews it on each page load. */
export const ANALYTICS_CHOICE_MAX_AGE = 60 * 60 * 24 * 365;

const CHANGE_EVENT = "ffb-analytics-change";

export type AnalyticsChoice = "on" | "off";

/**
 * The 27 EU members, the EU territories with a country code of their own, the
 * three other EEA states, the United Kingdom and Switzerland.
 */
const ASK_FIRST = new Set(
  (
    "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE " +
    "AX GF GP MF MQ RE YT " +
    "IS LI NO " +
    "GB CH"
  ).split(" "),
);

export function parseAnalyticsChoice(value: string | null | undefined): AnalyticsChoice | null {
  return value === "on" || value === "off" ? value : null;
}

/** Whether analytics starts on for a reader who has made no choice. */
export function analyticsStartsOn(
  country: string | null | undefined,
  globalPrivacyControl: boolean,
): boolean {
  if (globalPrivacyControl) return false;
  const code = country?.trim().toUpperCase() ?? "";
  // XX is an address nobody could place. Not known is treated as ask first.
  if (!/^[A-Z]{2}$/.test(code) || code === "XX") return false;
  return !ASK_FIRST.has(code);
}

/**
 * The function every part of the page asks, as script text for <head>. An error
 * (a browser that blocks cookies outright) answers off.
 */
export function analyticsChoiceScript(startsOn: boolean): string {
  return (
    "window.ffAnalyticsOn=function(){try{" +
    "if(window.ffAnalyticsHeldOff)return false;" +
    `var m=/(?:^|; )${ANALYTICS_CHOICE_COOKIE}=(on|off)(?:;|$)/.exec(document.cookie);` +
    "if(m)return m[1]==='on';" +
    "if(navigator.globalPrivacyControl)return false;" +
    `return ${startsOn ? "true" : "false"};` +
    "}catch(e){return false}};"
  );
}

declare global {
  interface Window {
    /** Whether analytics may run now. Defined in <head> on every page. */
    ffAnalyticsOn?: () => boolean;
    /** The reader turned it off and the browser kept no cookie. Lasts as long as the page. */
    ffAnalyticsHeldOff?: boolean;
    /** Sends Google's config command, once. Defined where the tag is rendered. */
    ffAnalyticsStart?: () => void;
  }
}

export function analyticsOnNow(): boolean {
  return window.ffAnalyticsOn?.() ?? false;
}

/** For useSyncExternalStore. */
export function subscribeToAnalyticsChoice(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

/** Tells Google's tag about a state it did not start in. */
export function applyAnalyticsState(on: boolean): void {
  const gtag = window.gtag as unknown as ((...args: unknown[]) => void) | undefined;
  gtag?.("consent", "update", { analytics_storage: on ? "granted" : "denied" });
  if (on) window.ffAnalyticsStart?.();
}

/** The choice the browser holds now. A browser that will not let it be read holds none. */
function savedChoice(): AnalyticsChoice | null {
  try {
    const entry = document.cookie
      .split("; ")
      .find((part) => part.startsWith(`${ANALYTICS_CHOICE_COOKIE}=`));
    return parseAnalyticsChoice(entry?.split("=")[1]);
  } catch {
    return null;
  }
}

/**
 * Save the reader's choice and act on it at once.
 *
 * `on` is the state that now holds. It is not the one asked for when the reader turns
 * analytics on and the browser refuses to keep the cookie. Off always holds, for the
 * open page at least. `saved` says whether the browser kept the choice.
 */
export function setAnalyticsChoice(on: boolean): { on: boolean; saved: boolean } {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ANALYTICS_CHOICE_COOKIE}=${on ? "on" : "off"}; Path=/; Max-Age=${ANALYTICS_CHOICE_MAX_AGE}; SameSite=Lax${secure}`;
  const saved = savedChoice() === (on ? "on" : "off");
  window.ffAnalyticsHeldOff = !on && !saved;
  const now = analyticsOnNow();
  applyAnalyticsState(now);
  if (!now) removeAnalyticsCookies();
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return { on: now, saved };
}

/**
 * Matches this page to a choice made in another tab, and clears the cookies of a
 * reader whose analytics is off but who was counted before that. Reads the live
 * answer, never a rendered one: before hydration ends the two can differ.
 */
export function syncAnalyticsState(): void {
  if (analyticsOnNow()) applyAnalyticsState(true);
  else removeAnalyticsCookies();
}

/**
 * Google sets its cookies on the widest domain it can, so each one is expired on
 * this host and on every parent of it.
 */
function removeAnalyticsCookies(): void {
  const parts = window.location.hostname.split(".");
  const domains = ["", ...parts.map((_, i) => `; Domain=.${parts.slice(i).join(".")}`)];
  for (const entry of document.cookie.split(";")) {
    const name = entry.split("=")[0].trim();
    if (name !== "_ga" && !name.startsWith("_ga_")) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Path=/; Max-Age=0${domain}`;
    }
  }
}
