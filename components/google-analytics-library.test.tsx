import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: false, path: "/", listeners: new Set<() => void>() }));
vi.mock("next/script", () => ({ default: ({ src }: { src: string }) => <i data-src={src} /> }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path }));
vi.mock("@/lib/analytics-consent", () => ({
  analyticsOnNow: () => h.on,
  syncAnalyticsState: () => {},
  subscribeToAnalyticsChoice: (fn: () => void) => {
    h.listeners.add(fn);
    return () => h.listeners.delete(fn);
  },
}));

const { GoogleAnalyticsLibrary } = await import("./google-analytics-library");

/** Mounts the library, then flips the reader's choice, and returns the script address each time. */
async function flip(...states: boolean[]) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  const src = () => container.all()[0]?.getAttribute("data-src") ?? null;
  await act(async () => root.render(<GoogleAnalyticsLibrary measurementId="G-TEST12345" />));
  const seen = [src()];
  for (const on of states) {
    await act(async () => {
      h.on = on;
      h.listeners.forEach((fn) => fn());
    });
    seen.push(src());
  }
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return seen;
}

const SRC = "https://www.googletagmanager.com/gtag/js?id=G-TEST12345";

beforeEach(() => {
  h.on = false;
  h.path = "/";
});

describe("GoogleAnalyticsLibrary", () => {
  it("loads nothing while analytics is off, and loads once the reader turns it on", async () => {
    expect(await flip(true, false)).toEqual([null, SRC, null]);
  });

  it("loads nothing in admin even when analytics is on", async () => {
    h.on = true;
    h.path = "/admin/orders";
    expect(await flip()).toEqual([null]);
  });

  // Last: a card is remembered for the rest of the page load.
  it("loads nothing on a draft card, or on any page after one until a full load", async () => {
    h.on = true;
    h.path = "/draft-card/abc";
    expect(await flip()).toEqual([null]);
    h.path = "/rankings";
    expect(await flip()).toEqual([null]);
  });
});
