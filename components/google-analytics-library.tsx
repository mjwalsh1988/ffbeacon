"use client";

import Script from "next/script";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { isUnmeasuredPath } from "@/lib/analytics";
import {
  analyticsOnNow,
  subscribeToAnalyticsChoice,
  syncAnalyticsState,
} from "@/lib/analytics-consent";

/** Set once this page load has shown a public draft card. */
let sawDraftCard = false;

/**
 * Google's library, on every page but /admin and the public draft cards (see
 * google-analytics.tsx). A reader who leaves admin for a measured page gets it then.
 * A page load that has shown a card never gets it, so Back then Forward cannot send
 * the card's address as the page arrived from. It is loaded only while the
 * reader has analytics on (lib/analytics-consent.ts). Rendered only when
 * isGoogleAnalyticsEnabled() says so, which checks the ID's format.
 */
export function GoogleAnalyticsLibrary({ measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  const on = useSyncExternalStore(subscribeToAnalyticsChoice, analyticsOnNow, () => false);
  // The choice may have been made in another tab. The library loads after this
  // runs, so the config is queued ahead of it.
  useEffect(() => {
    syncAnalyticsState();
  }, [on]);
  // Cards are only opened by a full page load, so the library is never there first.
  if (typeof window !== "undefined" && pathname.startsWith("/draft-card/")) sawDraftCard = true;
  if (!on || sawDraftCard || isUnmeasuredPath(pathname)) return null;
  return (
    <Script
      id="ga4-library"
      src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      strategy="afterInteractive"
    />
  );
}
