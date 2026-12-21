import { describe, expect, it } from "vitest";
import { decideLeagueBar, leagueBarName, useLeagueLabel } from "./league-bar";

const league = { sleeperLeagueId: "1048", name: "Dynasty Degens" };

describe("decideLeagueBar", () => {
  it("is hidden when the member home switch is off", () => {
    expect(
      decideLeagueBar({ switchOn: false, hasSavedHandle: true, currentLeague: league }),
    ).toBeNull();
  });

  it("is hidden for a guest and for a member with no saved handle", () => {
    expect(
      decideLeagueBar({ switchOn: true, hasSavedHandle: false, currentLeague: league }),
    ).toBeNull();
  });

  it("is hidden for a member with no current league", () => {
    expect(
      decideLeagueBar({ switchOn: true, hasSavedHandle: true, currentLeague: null }),
    ).toBeNull();
  });

  it("is hidden with the switch off even when an action is offered", () => {
    expect(
      decideLeagueBar({
        switchOn: false,
        hasSavedHandle: true,
        currentLeague: league,
        action: { label: "Use Dynasty Degens", href: "/tools/faab?league=1048" },
      }),
    ).toBeNull();
  });

  it("shows the league, its link and the switch link", () => {
    expect(
      decideLeagueBar({ switchOn: true, hasSavedHandle: true, currentLeague: league }),
    ).toEqual({
      leagueName: "Dynasty Degens",
      leagueHref: "/leagues/1048",
      switchHref: "/",
      action: null,
    });
  });

  it("carries the extra action through", () => {
    const action = { label: "Use Dynasty Degens", href: "/tools/faab?league=1048" };
    expect(
      decideLeagueBar({ switchOn: true, hasSavedHandle: true, currentLeague: league, action })
        ?.action,
    ).toEqual(action);
  });

  it("drops an action with no label or no link", () => {
    for (const action of [
      { label: " ", href: "/tools/faab" },
      { label: "Use it", href: "" },
      null,
    ]) {
      expect(
        decideLeagueBar({ switchOn: true, hasSavedHandle: true, currentLeague: league, action })
          ?.action,
      ).toBeNull();
    }
  });

  it("never puts a username on a link", () => {
    const view = decideLeagueBar({ switchOn: true, hasSavedHandle: true, currentLeague: league });
    expect(view?.leagueHref).not.toContain("username");
    expect(view?.switchHref).not.toContain("username");
  });

  it("gives a league with a blank name link text", () => {
    const view = decideLeagueBar({
      switchOn: true,
      hasSavedHandle: true,
      currentLeague: { sleeperLeagueId: "7", name: "  " },
    });
    expect(view?.leagueName).toBe("this league");
  });
});

describe("league bar wording", () => {
  it("trims the league name", () => {
    expect(leagueBarName("  The League ")).toBe("The League");
    expect(leagueBarName(null)).toBe("this league");
  });

  it("labels the extra link with the league name", () => {
    expect(useLeagueLabel("The League")).toBe("Use The League");
    expect(useLeagueLabel("")).toBe("Use this league");
  });
});
