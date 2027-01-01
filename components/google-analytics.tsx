import { analyticsChoiceScript } from "@/lib/analytics-consent";

/**
 * The Google tag, in two halves, and the reader's choice ahead of both.
 *
 * CONSENT COMES FIRST, IN THE SAME SCRIPT. The inline script defines
 * window.ffAnalyticsOn (lib/analytics-consent.ts) before any Google command, and
 * sets Google's consent default before the config. While analytics is off the
 * config is not sent and the library is not loaded, so the first page view sets
 * no cookie and sends nothing. ffAnalyticsStart sends the config once, now or
 * when the reader turns analytics on. The choice half is written on every page,
 * the tag half only where the site measures (production).
 *
 * The first half is a few bytes of inline script in <head>: it creates the
 * `dataLayer` queue and the `gtag` function and records the config. It runs
 * before React hydrates, so an event fired from an effect on the very first
 * render (the sign-in report, for instance) is queued rather than lost.
 *
 * The second half is Google's own library (google-analytics-library.tsx), about
 * 130 KB, loaded after the page is visible and working. It drains the queue when
 * it arrives.
 *
 * /admin AND /draft-card/ ARE NOT MEASURED (isUnmeasuredPath). The library is not loaded there. A reader who goes to
 * /admin from another page already has it, so Google's own off switch, the
 * ga-disable property, is defined here as a getter that reads the address each
 * time Google checks it. A flag set from an effect would be too late for the
 * page view GA sends on the history change itself. The same getter answers
 * "disabled" while the reader has analytics off, which stops a page that loaded
 * with it on.
 *
 * Page views need no code. GA's enhanced measurement listens for history
 * changes, so a client-side route change in the App Router counts as one; that
 * setting is on in the property and must stay on.
 *
 * `measurementId` is null unless `isGoogleAnalyticsEnabled()` says so, which also
 * checks the ID's format before it is written into the inline script below.
 */
const MEASUREMENT_ID_SHAPE = /^G-[A-Z0-9]{4,20}$/;

export function GoogleAnalyticsHead({
  measurementId,
  startsOn,
}: {
  measurementId: string | null;
  /** Whether analytics runs for a reader who has made no choice. */
  startsOn: boolean;
}) {
  // The layout's gate already checks this. Checked again here because this is
  // the line that writes the ID into a script, and a second caller must not be
  // able to skip the check by forgetting it.
  const tag = measurementId !== null && MEASUREMENT_ID_SHAPE.test(measurementId);
  const init = [
    analyticsChoiceScript(startsOn),
    ...(tag ? tagCommands(measurementId) : []),
  ].join("");
  return <script id="ga4-init" dangerouslySetInnerHTML={{ __html: init }} />;
}

function tagCommands(measurementId: string): string[] {
  return [
    `Object.defineProperty(window,'ga-disable-${measurementId}',{configurable:true,get:function(){return /^\\/(admin|draft-card)(\\/|$)/.test(location.pathname)||!window.ffAnalyticsOn()}});`,
    "window.dataLayer=window.dataLayer||[];",
    "function gtag(){dataLayer.push(arguments);}",
    "window.gtag=gtag;",
    "gtag('consent','default',{analytics_storage:ffAnalyticsOn()?'granted':'denied'});",
    `(function(){var started=false;window.ffAnalyticsStart=function(){if(started)return;started=true;gtag('js',new Date());gtag('config','${measurementId}');}})();`,
    "if(ffAnalyticsOn())ffAnalyticsStart();",
  ];
}
