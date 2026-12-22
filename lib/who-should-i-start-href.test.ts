import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { whoShouldIStartHref } from "./who-should-i-start-href";

const ROOT = resolve(__dirname, "..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("whoShouldIStartHref", () => {
  it("matches the lineups page link: p, league, roster", () => {
    const old = new URLSearchParams({ p: "A B,C D", league: "1048", roster: "3" });
    expect(
      whoShouldIStartHref({
        sleeperLeagueId: "1048",
        sleeperRosterId: 3,
        players: ["A B", "C D"],
      }),
    ).toBe(`/tools/who-should-i-start?${old.toString()}`);
  });

  it("matches the team page link: league and roster only", () => {
    const id = "1312182987554557952";
    expect(whoShouldIStartHref({ sleeperLeagueId: id, sleeperRosterId: 2 })).toBe(
      `/tools/who-should-i-start?league=${encodeURIComponent(id)}&roster=2`,
    );
  });

  it("carries the viewed week, after the league and roster", () => {
    expect(whoShouldIStartHref({ sleeperLeagueId: "9", sleeperRosterId: 1, week: 17 })).toBe(
      "/tools/who-should-i-start?league=9&roster=1&week=17",
    );
  });

  it("carries no player ids and no ?p= when given no players", () => {
    const href = whoShouldIStartHref({ sleeperLeagueId: "9", sleeperRosterId: 1, players: [] });
    expect(href).toBe("/tools/who-should-i-start?league=9&roster=1");
  });
});

describe("pages that link into Who Should I Start", () => {
  it("lineups and team pages build the address with the shared function", () => {
    expect(read("app/leagues/[league_id]/lineups/page.tsx")).toContain("whoShouldIStartHref(");
    expect(read("app/leagues/[league_id]/teams/[roster_id]/page.tsx")).toContain(
      "whoShouldIStartHref(",
    );
  });

  it("lineups and matchups render the action only behind the league jobs switch", () => {
    for (const path of [
      "app/leagues/[league_id]/lineups/page.tsx",
      "app/leagues/[league_id]/matchups/page.tsx",
    ]) {
      const text = read(path);
      expect(text).toContain("loadSiteLayout");
      expect(text.match(/<WhoShouldIStartAction\b/g)).toHaveLength(1);
      expect(text).toMatch(/leagueJobs\s*&&[\s\S]{0,300}<WhoShouldIStartAction/);
    }
  });
});
