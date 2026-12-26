/** The board carries the displayed share beside the model's availability. */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";

const mocks = vi.hoisted(() => ({ shown: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/projections/shown-availability", () => ({
  loadShownAvailability: mocks.shown,
}));
vi.mock("@/lib/power-pulse/load", async (original) => ({
  ...(await original<object>()),
  loadAccuracy: async () =>
    new Map([
      [
        "p1",
        {
          playerId: "p1",
          shrunkMultiplier: 1,
          beatRate: 0.5,
          availabilityRate: 1,
          ratioStdev: 0.4,
          weeksPlayed: 12,
        },
      ],
    ]),
  loadDefenseSplits: async () => new Map(),
}));

const { buildProjectionBoard } = await import("./projection-board");

const tables: Record<string, unknown[]> = {
  player_weekly_projections: [
    {
      player_id: "p1",
      week: 3,
      opponent: "CHI",
      stat_line: { pass_yd: 250 },
      availability: "projected",
    },
  ],
  players: [{ id: "p1", position: "QB", injury_status: null }],
};

const client = {
  from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "gte", "order", "range", "overrideTypes"]) {
      q[k] = () => q;
    }
    q.then = (resolve: (v: unknown) => unknown) => resolve({ data: tables[table], error: null });
    return q;
  },
} as never;

const build = () =>
  buildProjectionBoard(client, {
    scoringSettings: { pass_yd: 0.04, pass_td: 4, rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1, rec_td: 6 },
    season: 2026,
    fromWeek: 3,
    source: "sleeper",
    settings: DEFAULT_POWER_PULSE_SETTINGS,
  });

describe("buildProjectionBoard shown availability", () => {
  it("keeps both rates, and reads the shown one under the board's source", async () => {
    mocks.shown.mockResolvedValue(new Map([["p1", { rate: 0.67, weeksRuledOut: 9 }]]));
    const board = await build();
    expect(board.players.p1).toMatchObject({
      availability: 1,
      shownAvailability: 0.67,
      weeksRuledOut: 9,
    });
    expect(mocks.shown).toHaveBeenCalledWith(client, ["p1"], "pts_ppr", "sleeper");
  });

  it("leaves the share empty when there is none", async () => {
    mocks.shown.mockResolvedValue(new Map());
    expect((await build()).players.p1.shownAvailability).toBeNull();
  });

  it("throws on a failed read, so no board is cached", async () => {
    mocks.shown.mockResolvedValue(new Map([["p1", { rate: null, unread: true }]]));
    await expect(build()).rejects.toThrow("shown availability load failed");
  });
});
