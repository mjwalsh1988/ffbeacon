/**
 * A trade deadline passes on the clock alone, so the season gate is part of the
 * stored view's fingerprint.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/market-signals/read", () => ({ latestSignalComputedAt: async () => null }));
const week = vi.hoisted(() => ({ now: 10 as number | null }));
vi.mock("@/lib/nfl-week", () => ({
  loadLastKickoffByWeek: async () => new Map(),
  liveWeekFromKickoffs: () => week.now,
}));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => null }));

const { buildFingerprint, loadFingerprintInput } = await import("./cache");

function client() {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    limit: () => builder,
    then: (done: (v: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(done),
  };
  return { from: () => builder } as unknown as Parameters<typeof loadFingerprintInput>[0];
}

const load = () =>
  loadFingerprintInput(client(), {
    leagueRowId: "row",
    rosterId: 1,
    season: "2026",
    formatConfigId: "f",
    source: "ffbeacon",
    settingsVersion: 1,
    league: { status: "in_season", metadata: { settings: { type: 0, trade_deadline: 11 } } },
    isDynasty: false,
    now: new Date("2026-11-20T12:00:00Z"),
  });

describe("the season gate in the blueprint fingerprint", () => {
  it("changes the fingerprint once the deadline passes", async () => {
    week.now = 11;
    const before = await load();
    week.now = 12;
    const after = await load();
    expect(before.tradeGate).toBe("open");
    expect(after.tradeGate).toContain("Trades closed after week 11");
    expect(buildFingerprint(after)).not.toBe(buildFingerprint(before));
  });

  it("fails the read when neither source can name the week", async () => {
    week.now = null;
    await expect(load()).rejects.toThrow("could not work out the current week");
  });
});
