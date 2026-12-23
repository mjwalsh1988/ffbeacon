import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leagueViewHref } from "@/components/league-shell/load-league-view";

describe("Show all weeks link", () => {
  it("points at the league's transactions page", () => {
    const source = readFileSync(join(__dirname, "page.tsx"), "utf8");
    const rest = /<LeagueViewLink[\s\S]*?rest="([^"]*)"[\s\S]*?Show all weeks/.exec(source)?.[1];
    expect(rest).toBeDefined();
    expect(leagueViewHref("123", rest as string, null, "week=3", { week: null, offset: null })).toBe(
      "/leagues/123/transactions",
    );
  });
});
