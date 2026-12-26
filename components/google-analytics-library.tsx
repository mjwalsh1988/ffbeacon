"use client";

import Script from "next/script";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { isAdminPath } from "@/lib/analytics";
import {
  analyticsOnNow,
  subscribeToAnalyticsChoice,
  syncAnalyticsState,
} from "@/lib/analytics-consent";

/**
 * Google's library, on every page but /admin (see google-analytics.tsx). A reader
 * who leaves /admin for a measured page gets it then. It is loaded only while the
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
  if (!on || isAdminPath(pathname)) return null;
  return (
    <Script
      id="ga4-library"
      src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      strategy="afterInteractive"
    />
  );
}
