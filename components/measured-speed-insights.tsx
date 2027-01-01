"use client";

/**
 * Vercel Speed Insights, on every page but the public draft cards. A card's address is
 * the only key to it, so nothing about those pages is sent. A mock draft room's code
 * is its invite link, so it is masked in the address that is sent.
 */

import { SpeedInsights } from "@vercel/speed-insights/next";

const ROOM_CODE = /(\/mock-draft\/|[?&]from=)[0-9a-z]{10}(?![0-9a-z])/g;

function hideAddressKeys<E extends { url: string }>(event: E): E | null {
  if (new URL(event.url, "https://ffbeacon.com").pathname.startsWith("/draft-card/")) return null;
  const url = event.url.replace(ROOM_CODE, "$1[code]");
  return url === event.url ? event : { ...event, url };
}

export function MeasuredSpeedInsights() {
  return <SpeedInsights beforeSend={hideAddressKeys} />;
}
