import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function read(...parts: string[]): string {
  return readFileSync(join(process.cwd(), ...parts), "utf8");
}

describe("Use this league makes the pick the current league", () => {
  const panel = read("app", "tools", "faab", "league-panel.tsx");

  it("calls the action then refreshes, in one place", () => {
    const call = panel.indexOf("void rememberCurrentLeague(id)");
    expect(call).toBeGreaterThan(-1);
    expect(call).toBe(panel.lastIndexOf("rememberCurrentLeague(id)") - "void ".length);
  });

  it("remembers a new pick only after its free agents load, when the league is stored", () => {
    const press = panel.indexOf("setCommittedLeagueId(selectedLeagueId);");
    expect(press).toBeGreaterThan(-1);
    const handler = panel.slice(press, press + 700);
    // An already loaded league is remembered at once; a new pick is left for
    // the load's success branch.
    expect(handler).toMatch(
      /if \(selectedLeagueId === committedLeagueId\) \{\s*rememberLeagueRef\.current\(selectedLeagueId\);\s*\} else \{\s*rememberPressedRef\.current = selectedLeagueId;/,
    );
    const loaded = panel.indexOf("setValueBoard(result.valueBoard);");
    expect(panel.slice(loaded, loaded + 400)).toMatch(
      /if \(rememberPressedRef\.current === committedLeagueId\) \{\s*rememberPressedRef\.current = null;\s*rememberLeagueRef\.current\(committedLeagueId\);/,
    );
    // Never on a failed load: the error branch returns before it.
    const failed = panel.indexOf("setFreeAgentError(result.error);");
    expect(failed).toBeLessThan(loaded);
    expect(panel.slice(failed, loaded)).not.toContain("rememberLeagueRef");
  });

  it("does not call it from the automatic commit or the radio change", () => {
    expect(panel.match(/rememberCurrentLeague\(/g)).toHaveLength(1);
    const auto = panel.indexOf("setCommittedLeagueId(pick.committedLeagueId);");
    expect(auto).toBeGreaterThan(-1);
    expect(panel.slice(auto, auto + 400)).not.toContain("rememberCurrentLeague");
  });
});

describe("RememberLeague refreshAfter", () => {
  const piece = read("components", "cockpit", "remember-league.tsx");
  const slot = read("components", "cockpit", "remember-league-slot.tsx");

  it("tells the bar only when a name is given, after the action settles, and never refreshes", () => {
    expect(piece).toContain("announceName = null");
    expect(piece).toMatch(
      /if \(announceName\) \{\s*void pending\s*\.then\(\(\) => announceCurrentLeague\(\{ sleeperLeagueId, leagueName: announceName \}\)\)/,
    );
    expect(piece).not.toContain("router.refresh");
    expect(piece.indexOf("if (sleeperLeagueId === currentLeagueId) return;")).toBeLessThan(
      piece.indexOf("rememberCurrentLeague(sleeperLeagueId)"),
    );
  });

  it("passes the league's name through the slot only when asked", () => {
    expect(slot).toContain("announce?: boolean");
    expect(slot).toContain("announceName={announce ? decision.leagueName : null}");
  });
});

describe("the bar hears a league picked inside a tool", () => {
  const strip = read("components", "cockpit", "league-bar-strip.tsx");

  it("listens for the event and drops the links built for the old league", () => {
    expect(strip).toContain("window.addEventListener(CURRENT_LEAGUE_EVENT, onPick);");
    expect(strip).toContain("window.removeEventListener(CURRENT_LEAGUE_EVENT, onPick);");
    expect(strip).toMatch(/leagueHref: leagueHref\(picked\.sleeperLeagueId, "", null\),\s*action: null,/);
  });

  it("the FAAB panel never refreshes the page for it and stays quiet on somebody else's leagues", () => {
    const panel = read("app", "tools", "faab", "league-panel.tsx");
    const at = panel.indexOf("void rememberCurrentLeague(id)");
    const block = panel.slice(at - 300, at + 300);
    expect(block).not.toContain("router.refresh");
    expect(block).toContain("if (!ownList) return;");
    expect(block).toContain("if (leagueName) announceCurrentLeague(");
  });
});
