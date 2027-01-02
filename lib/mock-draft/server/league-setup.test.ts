import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ claim: vi.fn(), row: vi.fn(), eq: vi.fn(), context: vi.fn() }));
vi.mock("./limits", () => ({ claimSlot: mocks.claim }));
vi.mock("@/lib/league-format-resolution", () => ({ resolveLeagueContext: mocks.context }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          mocks.eq(...args);
          return { maybeSingle: mocks.row };
        },
      }),
    }),
  }),
}));

import { readLeagueForSetup } from "./league-setup";

const stored = (type: number) => ({
  name: "DARN",
  total_rosters: 12,
  roster_positions: ["QB", "BN"],
  scoring_settings: { rec: 1 },
  metadata: { settings: { type } },
});

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.claim.mockReset().mockResolvedValue(null);
  mocks.row.mockReset().mockResolvedValue({ data: stored(2), error: null });
  mocks.eq.mockReset();
  mocks.context.mockReset().mockResolvedValue({ formatSlug: "dynasty-ppr-sflex" });
});

it("gives a dynasty league's facts and its one format, on FF Beacon values", async () => {
  expect(await readLeagueForSetup("u", "1312")).toEqual({
    ok: true,
    league: {
      name: "DARN",
      totalRosters: 12,
      rosterPositions: ["QB", "BN"],
      scoringSettings: { rec: 1 },
      settings: { type: 2 },
    },
    resolvedFormatSlug: "dynasty-ppr-sflex",
  });
  expect(mocks.eq).toHaveBeenCalledWith("sleeper_league_id", "1312");
  expect(mocks.context.mock.calls[0]![2]).toBe("ffbeacon");
});

it.each([0, 1, 3])("does not use a league of type %i", async (type) => {
  mocks.row.mockResolvedValue({ data: stored(type), error: null });
  expect(await readLeagueForSetup("u", "1312")).toEqual({
    ok: false,
    problem: { code: "not_dynasty", leagueName: "DARN" },
  });
});

it("cleans the name of a league it does not use", async () => {
  const named = async (name: string) => {
    mocks.row.mockResolvedValue({ data: { ...stored(0), name }, error: null });
    const read = await readLeagueForSetup("u", "1312");
    return read.ok ? null : read.problem;
  };
  const turned = `${String.fromCharCode(0x202e)}DARN`;
  expect(await named(turned)).toEqual({ code: "not_dynasty", leagueName: "DARN" });
  expect(await named("  ")).toEqual({ code: "not_dynasty", leagueName: "your league" });
});

it("refuses a bad id before it reads or counts anything", async () => {
  for (const bad of ["abc", "", ["1312"], undefined]) {
    expect(await readLeagueForSetup("u", bad)).toEqual({ ok: false, problem: { code: "not_found" } });
  }
  expect(mocks.claim).not.toHaveBeenCalled();
  expect(mocks.row).not.toHaveBeenCalled();
});

it("keeps a league that is not there apart from a read that failed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.row.mockResolvedValue({ data: null, error: null });
  expect(await readLeagueForSetup("u", "1312")).toMatchObject({ problem: { code: "not_found" } });
  const failed = { ok: false, problem: { code: "failed", leagueId: "1312" } };
  mocks.row.mockResolvedValue({ data: null, error: { message: "down" } });
  expect(await readLeagueForSetup("u", "1312")).toEqual(failed);
  mocks.row.mockResolvedValue({ data: stored(2), error: null });
  mocks.context.mockRejectedValue(new Error("down"));
  expect(await readLeagueForSetup("u", "1312")).toEqual(failed);
});

it("reads nothing once the limit is reached", async () => {
  mocks.claim.mockResolvedValue({ ok: false, code: "rate_limited" });
  expect(await readLeagueForSetup("u", "1312")).toMatchObject({ problem: { code: "failed" } });
  expect(mocks.row).not.toHaveBeenCalled();
});
