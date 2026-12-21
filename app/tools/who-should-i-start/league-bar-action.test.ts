import { describe, expect, it } from "vitest";
import { focusBoardHeadingOnLoad, startSitLeagueBarAction } from "./league-bar-action";
import { buildBoardUrl, START_SIT_BOARD_HEADING_ID, TOOL_PATH } from "./page-helpers";

const LEAGUE = { sleeperLeagueId: "1180000000000000001", name: "Dynasty Dads" };

describe("startSitLeagueBarAction", () => {
  it("offers Use {league name} with the league and the roster added", () => {
    const action = startSitLeagueBarAction({
      hasPlayers: true,
      params: { p: "josh-allen,lamar-jackson" },
      league: LEAGUE,
      rosterId: 4,
    });
    expect(action).toEqual({
      label: "Use Dynasty Dads",
      href: `${TOOL_PATH}?p=josh-allen%2Clamar-jackson&league=1180000000000000001&roster=4#start-sit-board-heading`,
      fullNavigation: true,
    });
  });

  it("moves focus to the heading on load only for a league address ending in its fragment", () => {
    expect(focusBoardHeadingOnLoad("118", `#${START_SIT_BOARD_HEADING_ID}`)).toBe(true);
    expect(focusBoardHeadingOnLoad(null, `#${START_SIT_BOARD_HEADING_ID}`)).toBe(false);
    expect(focusBoardHeadingOnLoad("118", "")).toBe(false);
    expect(focusBoardHeadingOnLoad("118", "#other")).toBe(false);
  });

  it("ends the link on the board heading, so focus has a target", () => {
    const action = startSitLeagueBarAction({
      hasPlayers: true,
      params: { p: "josh-allen,lamar-jackson" },
      league: LEAGUE,
      rosterId: 4,
    });
    expect(new URL(action?.href ?? "", "https://example.test").hash).toBe(
      `#${START_SIT_BOARD_HEADING_ID}`,
    );
  });

  it("keeps every other board param", () => {
    const action = startSitLeagueBarAction({
      hasPlayers: true,
      params: { p: "a-b,c-d", start: "1", week: "9", format: "sf-ppr", source: "ffbeacon" },
      league: LEAGUE,
      rosterId: 12,
    });
    const url = new URL(action?.href ?? "", "https://example.test");
    expect(url.pathname).toBe(TOOL_PATH);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      p: "a-b,c-d",
      start: "1",
      week: "9",
      format: "sf-ppr",
      source: "ffbeacon",
      league: "1180000000000000001",
      roster: "12",
    });
  });

  it("never puts a username on the link", () => {
    const action = startSitLeagueBarAction({
      hasPlayers: true,
      params: { p: "a-b,c-d" },
      league: LEAGUE,
      rosterId: 1,
    });
    expect(action?.href).not.toContain("username");
  });

  it("writes an old a and b link as p so the players are kept", () => {
    const action = startSitLeagueBarAction({
      hasPlayers: true,
      params: { a: "josh-allen", b: "lamar-jackson" },
      league: LEAGUE,
      rosterId: 2,
    });
    const url = new URL(action?.href ?? "", "https://example.test");
    expect(url.searchParams.get("p")).toBe("josh-allen,lamar-jackson");
    expect(url.searchParams.get("a")).toBeNull();
  });

  it("offers nothing on the empty board", () => {
    expect(
      startSitLeagueBarAction({ hasPlayers: false, params: {}, league: LEAGUE, rosterId: 4 }),
    ).toBeNull();
    expect(
      startSitLeagueBarAction({
        hasPlayers: false,
        params: { p: "josh-allen" },
        league: LEAGUE,
        rosterId: 4,
      }),
    ).toBeNull();
  });

  it("offers nothing when the page already has a league param", () => {
    expect(
      startSitLeagueBarAction({
        hasPlayers: true,
        params: { p: "a-b,c-d", league: "999", roster: "3" },
        league: LEAGUE,
        rosterId: 4,
      }),
    ).toBeNull();
    // The same league as the current one, and a league with no roster beside it.
    expect(
      startSitLeagueBarAction({
        hasPlayers: true,
        params: { p: "a-b,c-d", league: [LEAGUE.sleeperLeagueId] },
        league: LEAGUE,
        rosterId: 4,
      }),
    ).toBeNull();
  });

  it("offers nothing when no roster was found", () => {
    for (const rosterId of [null, 0, -1, 1.5, Number.NaN]) {
      expect(
        startSitLeagueBarAction({
          hasPlayers: true,
          params: { p: "a-b,c-d" },
          league: LEAGUE,
          rosterId,
        }),
      ).toBeNull();
    }
  });

  it("still has link text for a league with a blank name", () => {
    const action = startSitLeagueBarAction({
      hasPlayers: true,
      params: { p: "a-b,c-d" },
      league: { sleeperLeagueId: "5", name: "  " },
      rosterId: 1,
    });
    expect(action?.label).toBe("Use this league");
  });
});

describe("buildBoardUrl", () => {
  it("carries only the board's own params and applies the overrides", () => {
    expect(buildBoardUrl(TOOL_PATH, {}, {})).toBe(TOOL_PATH);
    expect(
      buildBoardUrl(
        TOOL_PATH,
        { p: "a-b,c-d", league: "77", roster: "3", lens: "old" },
        { league: undefined, roster: undefined },
      ),
    ).toBe(`${TOOL_PATH}?p=a-b%2Cc-d`);
    expect(buildBoardUrl(TOOL_PATH, { p: ["x-y", "z"], week: "4" }, { week: "5" })).toBe(
      `${TOOL_PATH}?p=x-y&week=5`,
    );
  });
});
