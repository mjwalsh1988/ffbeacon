/**
 * The league link builders (cockpit merge M7). Each row is a string a page
 * built by hand before the merge, and the builder call that now produces it.
 * A file moved onto the builders adds its rows to the table for its shapes.
 */

import { describe, expect, it } from "vitest";
import {
  leagueHref,
  leagueHrefWithParams,
  leaguePath,
  leagueTabHref,
  withUsername,
} from "@/lib/league-links";
import { leagueTabHref as tabHrefFromNav } from "@/components/league-shell/nav-items";
import { withUsername as withUsernameFromSchedule } from "@/components/league-schedule/format";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";

const ID = "1312182987554557952";
const viaLink: SleeperViewer = {
  username: "some.one-else_9",
  sleeperUserId: null,
  displayName: null,
  avatar: null,
  source: "url",
};
const saved: SleeperViewer = { ...viaLink, sleeperUserId: "77", source: "saved" };

/** The hand-written ternary many pages carried, as it was. */
const byHand = (path: string, u: string | null) =>
  u ? `${path}${path.includes("?") ? "&" : "?"}username=${encodeURIComponent(u)}` : path;

describe("withUsername", () => {
  it("is the one function, re-exported from its old home", () => {
    expect(withUsernameFromSchedule).toBe(withUsername);
  });

  it("leaves the path alone with no handle", () => {
    expect(withUsername("/leagues/1", null)).toBe("/leagues/1");
    expect(withUsername("/leagues/1?tab=teams", "")).toBe("/leagues/1?tab=teams");
  });

  it("appends with ? or & and encodes the handle", () => {
    expect(withUsername("/leagues/1", "a b")).toBe("/leagues/1?username=a%20b");
    expect(withUsername("/leagues/1?tab=teams", "a&b")).toBe("/leagues/1?tab=teams&username=a%26b");
  });
});

describe("leaguePath and leagueHref", () => {
  const RESTS = [
    "",
    "?tab=teams",
    "/transactions",
    "/power-pulse",
    "/trade-ideas",
    "/matchups",
    "/positional-war",
    "/decisions",
    "/blueprint?roster=2",
    "/teams/7",
    "/matchups/15/2",
    "/matchups?view=week&week=15",
    "/lineups?roster=2&week=15",
  ];

  it("builds the clean address", () => {
    for (const rest of RESTS) expect(leaguePath(ID, rest)).toBe(`/leagues/${ID}${rest}`);
    expect(leaguePath(ID)).toBe(`/leagues/${ID}`);
  });

  it("gives the string the hand-written ternaries gave, with and without a handle", () => {
    for (const rest of RESTS) {
      for (const u of [null, "mjwalsh", "some.one-else_9", "odd name&x"]) {
        expect(leagueHref(ID, rest, u), `${rest} ${u}`).toBe(byHand(`/leagues/${ID}${rest}`, u));
      }
    }
    expect(leagueHref(ID)).toBe(`/leagues/${ID}`);
  });

  it("leaves a fragment to the caller, after the handle", () => {
    expect(`${leagueHref(ID, "?tab=teams", "mjwalsh")}#team-7`).toBe(
      `/leagues/${ID}?tab=teams&username=mjwalsh#team-7`,
    );
  });
});

describe("leagueHrefWithParams", () => {
  it("keeps the caller's parameter order and adds no question mark for none", () => {
    const params = new URLSearchParams();
    expect(leagueHrefWithParams(ID, "/transactions", params)).toBe(`/leagues/${ID}/transactions`);
    params.set("tab", "teams");
    params.set("username", "mjwalsh");
    params.set("name", "Price Check Army");
    expect(leagueHrefWithParams(ID, "", params)).toBe(
      `/leagues/${ID}?tab=teams&username=mjwalsh&name=Price+Check+Army`,
    );
  });
});

describe("leagueTabHref", () => {
  it("is the one function, re-exported from its old home", () => {
    expect(tabHrefFromNav).toBe(leagueTabHref);
  });

  it("gives every address it gave before the move", () => {
    const routes = [
      "blueprint",
      "lineups",
      "transactions",
      "power-pulse",
      "leaderboards",
      "positional-war",
      "decisions",
      "trade-ideas",
      "matchups",
      "waivers",
    ] as const;
    for (const tab of routes) {
      expect(leagueTabHref(ID, tab, null)).toBe(`/leagues/${ID}/${tab}`);
      expect(leagueTabHref(ID, tab, saved)).toBe(`/leagues/${ID}/${tab}`);
      expect(leagueTabHref(ID, tab, viaLink)).toBe(
        `/leagues/${ID}/${tab}?username=some.one-else_9`,
      );
    }
    for (const tab of ["overview", "teams"] as const) {
      expect(leagueTabHref(ID, tab, null)).toBe(`/leagues/${ID}?tab=${tab}`);
      expect(leagueTabHref(ID, tab, saved)).toBe(`/leagues/${ID}?tab=${tab}`);
      // The handle comes before the tab, as it always has.
      expect(leagueTabHref(ID, tab, viaLink)).toBe(
        `/leagues/${ID}?username=some.one-else_9&tab=${tab}`,
      );
    }
  });

  it("sends Build a trade to the Trade Ideas build mode (D14)", () => {
    expect(leagueTabHref(ID, "trade", null)).toBe(`/leagues/${ID}/trade-ideas?mode=build`);
    expect(leagueTabHref(ID, "trade", saved)).toBe(`/leagues/${ID}/trade-ideas?mode=build`);
    expect(leagueTabHref(ID, "trade", viaLink)).toBe(
      `/leagues/${ID}/trade-ideas?mode=build&username=some.one-else_9`,
    );
  });
});
