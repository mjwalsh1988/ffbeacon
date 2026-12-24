"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { isAdminPath } from "@/lib/analytics";

/**
 * Google's library, on every page but /admin (see google-analytics.tsx). A reader
 * who leaves /admin for a measured page gets it then. Rendered only when
 * isGoogleAnalyticsEnabled() says so, which checks the ID's format.
 */
export function GoogleAnalyticsLibrary({ measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  if (isAdminPath(pathname)) return null;
  return (
    <Script
      id="ga4-library"
      src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      strategy="afterInteractive"
    />
  );
}
