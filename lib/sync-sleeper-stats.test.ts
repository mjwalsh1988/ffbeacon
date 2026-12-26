import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./sleeper", () => ({
  getNflState: vi.fn(),
  getWeeklyStatsOrNull: vi.fn(),
}));

import { runSleeperStatsSync, teamsMissingDefSnaps } from "./sync-sleeper-stats";
import { getNflState, getWeeklyStatsOrNull } from "./sleeper";

function fakeClient() {
  const upserts: Array<{ week: number; season_type?: string }[]> = [];
  const client = {
    from: (table: string) => {
      if (table === "players") {
        return {
          select: () => ({
            order: () => ({
              range: () =>
                Promise.resolve({
                  data: [{ id: "P1", external_ids: { sleeper: "s1" } }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === "player_stats") {
        return {
          upsert: (rows: { week: number }[]) => {
            upserts.push(rows);
            return Promise.resolve({ error: null });
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  return { client: client as never, upserts };
}

const entry = { sleeperId: "s1", payload: { player_id: "s1", stats: { pts_ppr: 10 } } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("runSleeperStatsSync: a failed week is not an empty week", () => {
  it("stores the weeks that answered, then throws naming the week that did not", async () => {
    vi.mocked(getWeeklyStatsOrNull).mockImplementation(async (_type, _season, week) =>
      week === 3 ? null : [entry],
    );
    const { client, upserts } = fakeClient();

    await expect(
      runSleeperStatsSync(client, { season: 2026, seasonType: "regular", week: 4, lookbackWeeks: 1 }),
    ).rejects.toThrow(/week\(s\) 3/);

    // Week 4 still went in.
    expect(upserts.flat().map((r) => r.week)).toEqual([4]);
  });

  it("an empty answer is still a successful week", async () => {
    vi.mocked(getWeeklyStatsOrNull).mockResolvedValue([]);
    const { client } = fakeClient();

    const result = await runSleeperStatsSync(client, {
      season: 2026,
      seasonType: "regular",
      week: 4,
      lookbackWeeks: 1,
    });

    expect(result.ok).toBe(true);
    expect(result.perWeek).toEqual([
      { week: 4, entries: 0, matched: 0, teamsMissingSnaps: [] },
      { week: 3, entries: 0, matched: 0, teamsMissingSnaps: [] },
    ]);
  });
});

describe("teams with no defensive snap counts", () => {
  const row = (team: string, stats: Record<string, number>) => ({
    sleeperId: "s1",
    payload: { player_id: "s1", team, stats },
  });
  const week = [
    row("GB", { idp_tkl: 3 }),
    row("SF", { idp_tkl: 2 }),
    row("SF", { def_snp: 60 }),
    row("DET", { rec_yd: 40 }),
  ];

  it("names only the teams with IDP stats and not one count", () => {
    expect(teamsMissingDefSnaps(week)).toEqual(["GB"]);
  });

  it("warns for the finished week and not the one in progress", async () => {
    vi.mocked(getWeeklyStatsOrNull).mockResolvedValue(week);
    const { client } = fakeClient();

    const result = await runSleeperStatsSync(client, {
      season: 2026,
      seasonType: "regular",
      week: 4,
      lookbackWeeks: 1,
    });

    expect(result.perWeek.map((w) => w.teamsMissingSnaps)).toEqual([[], ["GB"]]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("wk3: no defensive snap counts for 1 team(s): GB"));
  });
});

describe("the playoffs", () => {
  const state = (week: number) =>
    vi.mocked(getNflState).mockResolvedValue({ season: "2026", season_type: "post", week } as never);

  it.each([19, 1, 22])("asks for all four rounds and week 18 when the state reports week %i", async (week) => {
    state(week);
    vi.mocked(getWeeklyStatsOrNull).mockResolvedValue([]);
    const { client } = fakeClient();

    const result = await runSleeperStatsSync(client);

    expect(result.weeks).toEqual([4, 3, 2, 1, 18]);
    expect(vi.mocked(getWeeklyStatsOrNull).mock.calls.map((c) => [c[0], c[2]])).toEqual([
      ["post", 4],
      ["post", 3],
      ["post", 2],
      ["post", 1],
      ["regular", 18],
    ]);
  });

  it("warns about snap counts only for a round a later one has followed", async () => {
    state(19);
    const gap = { sleeperId: "s1", payload: { player_id: "s1", team: "GB", stats: { idp_tkl: 3 } } };
    vi.mocked(getWeeklyStatsOrNull).mockImplementation(async (_type, _season, week) => (week > 2 ? [] : [gap]));
    const { client } = fakeClient();

    const result = await runSleeperStatsSync(client);

    expect(result.perWeek.map((w) => [w.week, w.teamsMissingSnaps])).toEqual([
      [4, []],
      [3, []],
      [2, []],
      [1, ["GB"]],
      [18, []],
    ]);
  });

  it("stores week 18 as a regular week and warns about its snap counts", async () => {
    state(1);
    const gap = { sleeperId: "s1", payload: { player_id: "s1", team: "GB", stats: { idp_tkl: 3 } } };
    vi.mocked(getWeeklyStatsOrNull).mockImplementation(async (type) => (type === "regular" ? [gap] : []));
    const { client, upserts } = fakeClient();

    const result = await runSleeperStatsSync(client);

    expect(upserts.flat()).toMatchObject([{ week: 18, season_type: "regular" }]);
    expect(result.perWeek.at(-1)).toMatchObject({ week: 18, teamsMissingSnaps: ["GB"] });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("regular wk18: no defensive snap counts"));
  });

  it("names the season type when week 18 is the request that fails", async () => {
    state(1);
    vi.mocked(getWeeklyStatsOrNull).mockImplementation(async (type) => (type === "regular" ? null : []));
    const { client } = fakeClient();

    await expect(runSleeperStatsSync(client)).rejects.toThrow(/post week\(s\) regular 18/);
  });
});
