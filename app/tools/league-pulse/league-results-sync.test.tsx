/**
 * Sync all on the dashboard list, pressed: its progress outlives the quick
 * filter, and a queued batch with no state to show is still polled.
 */
import {
  byRole,
  click,
  mount,
  pageText,
  tick,
  type,
  unmount,
  all,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeagueResults } from "./league-results";
import { IDLE_BULK_SYNC_STATE } from "@/lib/league-bulk-sync-types";
import type { SleeperLeague } from "@/lib/sleeper";

vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router, usePathname: () => "/", useSearchParams: () => new URLSearchParams() };
});

const leagues: SleeperLeague[] = Array.from({ length: 6 }, (_, i) => ({
  league_id: String(101 + i),
  name: `League ${101 + i}`,
  season: "2026",
  sport: "nfl",
  status: "in_season",
  total_rosters: 12,
}));

const running = {
  ...IDLE_BULK_SYNC_STATE,
  requestId: "r1",
  active: true,
  total: 6,
  pending: 6,
  canStart: false,
};

const open = async () => {
  await mount(
    createElement(LeagueResults, {
      variant: "dashboard",
      leagues,
      season: "2026",
      sleeperUsername: null,
      bulkSync: IDLE_BULK_SYNC_STATE,
    }),
  );
  await click(byRole("button", "Sync all 6 of your leagues. Runs once every 12 hours."));
  await tick();
};

describe("Sync all after a press", () => {
  let poll: () => Response;
  let posted: object;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST" ? Response.json(posted) : poll(),
      ),
    );
    poll = () => Response.json({ state: running });
    posted = { queued: 6, state: running };
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps its progress when the filter empties the list and is cleared", async () => {
    await open();
    const box = all().find((el) => el.nodeName === "INPUT")!;
    await type(box, "zzzz");
    expect(pageText()).not.toContain("Sync all leagues");
    await type(box, "");
    expect(pageText()).toContain("0 of 6 done.");
    const before = vi.mocked(fetch).mock.calls.length;
    await tick(2100);
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(before);
  });

  it("polls a queued batch sent with no state, and keeps it up through a 503", async () => {
    posted = { queued: 6 };
    poll = () => Response.json({ error: "x" }, { status: 503 });
    await open();
    await tick(2100);
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method !== "POST")).toBe(true);
    expect(pageText()).toContain("0 of 6 done.");
  });
});
