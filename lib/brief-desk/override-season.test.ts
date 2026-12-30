/**
 * The admin override can still name the Super Bowl week after Sleeper has moved
 * on to the next season.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sleeper", () => ({
  getNflState: async () => ({ season: "2027", season_type: "off", week: 0, season_start_date: "2027-09-09" }),
}));
vi.mock("./settings", () => ({
  loadBriefDeskSettings: async () => ({ enabled: true, offSeasonMonthly: false, runWeekday: 2, runHourEt: 9 }),
}));

import { buildBundle } from "./bundle";

/**
 * An edition already in review stops the build right after the period is named.
 * The edition reads record the columns they filter on.
 */
function fakeAdmin(filtered: string[] = []) {
  return {
    from(table: string) {
      const data =
        table === "brief_editions" ? [{ id: "e", article_id: "a" }] : [{ id: "a", status: "in_review" }];
      const query: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) => resolve({ data, error: null }),
      };
      for (const name of ["select", "in", "order", "limit"]) query[name] = () => query;
      query.eq = (column: string) => (filtered.push(column), query);
      return query;
    },
  } as never;
}

const NOW = new Date("2027-02-17T12:00:00Z");

describe("a week override after the season has flipped", () => {
  it("names the ending season's Super Bowl week", async () => {
    const out = await buildBundle(fakeAdmin(), NOW, { season: "2026", week: 22 });
    expect(out).toMatchObject({ due: false, reason: "this period already has an edition in review" });
  });

  it("finds an existing edition by its close alone, whatever season it was filed under", async () => {
    const filtered: string[] = [];
    await buildBundle(fakeAdmin(filtered), NOW, { season: "2026", week: 22 });
    expect(filtered).toEqual(["period_end"]);
  });

  it("still refuses a season that is not the one ending", async () => {
    const out = await buildBundle(fakeAdmin(), NOW, { season: "2025", week: 22 });
    expect(out).toMatchObject({ due: false, reason: "the override names no period this season" });
  });
});
