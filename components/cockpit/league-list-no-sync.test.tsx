import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The member home's league list is LeagueResults, dashboard variant. Tabbing or
 * pointing along it must reach the network zero times: a league is synced only
 * when someone opens it or presses its own sync control.
 */

vi.mock("@/app/my-beacon/actions", () => ({
  setFeaturedLeague: vi.fn(),
  setLeagueShownOnProfile: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { LeagueResults } from "@/app/tools/league-pulse/league-results";
import type { SleeperLeague } from "@/lib/sleeper";

const leagues: SleeperLeague[] = ["101", "102", "103"].map((id) => ({
  league_id: id,
  name: `League ${id}`,
  season: "2026",
  sport: "nfl",
  status: id === "102" ? "drafting" : "in_season",
  total_rosters: 12,
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the member home league list", () => {
  it("makes no request when every league link is focused and hovered", async () => {
    const request = vi.fn(async () => new Response(null));
    vi.stubGlobal("fetch", request);
    // next/link reads it while mounting.
    vi.stubGlobal("self", globalThis);
    vi.useFakeTimers();
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () =>
      root.render(
        createElement(LeagueResults, {
          variant: "dashboard",
          leagues,
          season: "2026",
          sleeperUsername: null,
        }),
      ),
    );

    const links = container
      .all()
      .filter((el) => el.nodeName === "A" && el.getAttribute("href")?.startsWith("/leagues/"));
    for (const league of leagues) {
      expect(links.some((a) => a.getAttribute("href")!.includes(league.league_id))).toBe(true);
    }

    await act(async () => {
      for (const link of links) {
        link.focus();
        link.dispatchEvent(new FakeEvent("pointerover", { relatedTarget: null, pointerType: "mouse" }));
        link.dispatchEvent(new FakeEvent("mouseover", { relatedTarget: null }));
      }
      // Longer than any dwell delay a hover handler would wait out.
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(request).not.toHaveBeenCalled();

    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  });
});
