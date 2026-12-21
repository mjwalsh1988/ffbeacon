import { describe, expect, it } from "vitest";
import { faabLeagueBarAction, parseFaabLeagueParam } from "./league-param";

describe("parseFaabLeagueParam", () => {
  it("accepts digits only", () => {
    expect(parseFaabLeagueParam("1180000000000000001")).toBe("1180000000000000001");
    expect(parseFaabLeagueParam(["42", "43"])).toBe("42");
  });

  it("ignores anything else", () => {
    for (const value of [
      undefined,
      "",
      " 42",
      "42 ",
      "abc",
      "42abc",
      "-42",
      "4.2",
      "42/../admin",
      "42&username=someone",
      "1".repeat(33),
    ]) {
      expect(parseFaabLeagueParam(value)).toBeNull();
    }
    expect(parseFaabLeagueParam([])).toBeNull();
    expect(parseFaabLeagueParam(["abc", "42"])).toBeNull();
  });
});

describe("faabLeagueBarAction", () => {
  const league = { sleeperLeagueId: "1180000000000000001", name: "Dynasty Dads" };

  it("offers Use {league name} to the calculator with the league in the URL", () => {
    expect(faabLeagueBarAction({ leagueParam: null, league })).toEqual({
      label: "Use Dynasty Dads",
      href: "/tools/faab?league=1180000000000000001#faab-league-heading",
      fullNavigation: true,
    });
  });

  it("asks for a full page load, not a client-side navigation", () => {
    expect(faabLeagueBarAction({ leagueParam: null, league })?.fullNavigation).toBe(true);
  });

  it("ends the link on the league panel heading, so focus has a target", () => {
    const url = new URL(
      faabLeagueBarAction({ leagueParam: null, league })?.href ?? "",
      "https://example.test",
    );
    expect(url.hash).toBe("#faab-league-heading");
    expect(url.searchParams.get("league")).toBe("1180000000000000001");
  });

  it("offers nothing when the URL already names the current league", () => {
    expect(faabLeagueBarAction({ leagueParam: "1180000000000000001", league })).toBeNull();
  });

  it("still offers the link when the URL names any other league", () => {
    const withNoParam = faabLeagueBarAction({ leagueParam: null, league });
    // ?league=999 parses to "999" and ?league=abc parses to null. Neither is
    // the highlighted league, so both read as the page with no param.
    expect(faabLeagueBarAction({ leagueParam: "999", league })).toEqual(withNoParam);
    expect(faabLeagueBarAction({ leagueParam: parseFaabLeagueParam("abc"), league })).toEqual(
      withNoParam,
    );
    expect(withNoParam).not.toBeNull();
  });

  it("never puts a username on the link", () => {
    expect(faabLeagueBarAction({ leagueParam: null, league })?.href).not.toContain("username");
  });

  it("offers nothing for a stored league id that is not digits only", () => {
    expect(
      faabLeagueBarAction({ leagueParam: null, league: { sleeperLeagueId: "abc", name: "X" } }),
    ).toBeNull();
  });

  it("still has link text for a league with a blank name", () => {
    expect(
      faabLeagueBarAction({ leagueParam: null, league: { sleeperLeagueId: "5", name: "" } })?.label,
    ).toBe("Use this league");
  });
});
