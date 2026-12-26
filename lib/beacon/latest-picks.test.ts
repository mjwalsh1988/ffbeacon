import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { loadLatestPicks, newestOfEachPick, picksNoLongerListed } from "./latest-picks";
import { NO_PICKS_FUNCTION, withPicksFunction } from "./latest-picks.test-support";

const at = (day: number) => new Date(Date.UTC(2026, 0, day, 7)).toISOString();

describe("loadLatestPicks", () => {
  const row = {
    season: 2027,
    round: 1,
    pick_position: "early",
    format_config_id: "f1",
    value: 4000,
    metadata: {},
    captured_at: at(9),
  };

  it("says when the function is missing, so the caller reads the history", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = withPicksFunction(fakeDb().client, NO_PICKS_FUNCTION);
    expect(await loadLatestPicks(client, "ktc", ["f1"])).toBeNull();
  });

  it("keeps the newest row of each pick from a history, however old it is", () => {
    const history = [
      row,
      { ...row, captured_at: at(8), value: 3000 },
      { ...row, captured_at: at(2), season: 2020, value: 77 },
      { ...row, captured_at: at(1), season: 2020, value: 70 },
    ];
    expect(newestOfEachPick(history).map((p) => [p.season, p.value])).toEqual([
      [2027, 4000],
      [2020, 77],
    ]);
  });

  it("reads more than 1,000 picks from the function", async () => {
    const many = Array.from({ length: 1500 }, (_, i) => ({ ...row, season: i }));
    const client = withPicksFunction(fakeDb().client, { data: many, error: null });
    expect(await loadLatestPicks(client, "ktc", ["f1"])).toHaveLength(1500);
  });

  it("throws on any other failure", async () => {
    const error = { message: "permission denied" };
    const client = withPicksFunction(fakeDb().client, { data: null, error });
    await expect(loadLatestPicks(client, "ktc", ["f1"])).rejects.toThrow("permission denied");
  });
});

describe("picksNoLongerListed", () => {
  const pick = (season: number, format_config_id: string, captured_at: string) => ({
    season,
    format_config_id,
    captured_at,
  });

  it("names the seasons missing from their own format's newest list", () => {
    expect(
      picksNoLongerListed([
        pick(2026, "f1", at(3)),
        pick(2026, "f2", at(4)),
        pick(2027, "f1", at(9)),
        pick(2027, "f2", at(9)),
      ]),
    ).toEqual(["2026 (2 prices, last listed Jan 4, 2026)"]);
  });

  it("names nothing when the source has gone quiet for one format or for all", () => {
    expect(picksNoLongerListed([pick(2027, "f1", at(3)), pick(2027, "f2", at(9))])).toEqual([]);
    expect(picksNoLongerListed([])).toEqual([]);
  });
});
