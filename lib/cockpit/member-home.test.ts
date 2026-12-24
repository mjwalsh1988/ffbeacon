import { describe, expect, it } from "vitest";
import {
  NO_LEAGUE_LINKS,
  cockpitGreeting,
  homeNeedsSessionCheck,
  leagueCountLine,
  leagueCountLineFor,
  memberHomeState,
  whichHome,
} from "./member-home";

const base = {
  handle: { username: "beacon" },
  handleLookupFailed: false,
  leaguesFailed: false,
  leagues: [] as unknown[],
};

describe("homeNeedsSessionCheck", () => {
  it("asks the session only with the switch on and a cookie", () => {
    expect(homeNeedsSessionCheck(true, true)).toBe(true);
    expect(homeNeedsSessionCheck(true, false)).toBe(false);
    expect(homeNeedsSessionCheck(false, true)).toBe(false);
    expect(homeNeedsSessionCheck(false, false)).toBe(false);
  });
});

describe("whichHome", () => {
  it("gives the cockpit home only with the switch, the cookie and a real session", () => {
    expect(
      whichHome({ switchOn: true, hasAuthCookie: true, signedIn: true }),
    ).toBe("cockpit");
  });

  it("gives the marketing page in every other case", () => {
    for (const switchOn of [true, false]) {
      for (const hasAuthCookie of [true, false]) {
        for (const signedIn of [true, false, null]) {
          if (switchOn && hasAuthCookie && signedIn === true) continue;
          expect(whichHome({ switchOn, hasAuthCookie, signedIn })).toBe(
            "marketing",
          );
        }
      }
    }
  });

  it("never lets the cookie hint alone render member content", () => {
    expect(
      whichHome({ switchOn: true, hasAuthCookie: true, signedIn: false }),
    ).toBe("marketing");
    expect(
      whichHome({ switchOn: true, hasAuthCookie: true, signedIn: null }),
    ).toBe("marketing");
  });

  it("keeps the marketing page for a signed-in member with the switch off", () => {
    expect(
      whichHome({ switchOn: false, hasAuthCookie: true, signedIn: true }),
    ).toBe("marketing");
  });
});

describe("cockpitGreeting", () => {
  it("uses the first name, trimmed", () => {
    expect(cockpitGreeting("Sam")).toBe("Welcome back, Sam.");
    expect(cockpitGreeting("  Sam  ")).toBe("Welcome back, Sam.");
  });

  it("has no name to use", () => {
    expect(cockpitGreeting(null)).toBe("Welcome back.");
    expect(cockpitGreeting(undefined)).toBe("Welcome back.");
    expect(cockpitGreeting("")).toBe("Welcome back.");
    expect(cockpitGreeting("   ")).toBe("Welcome back.");
  });
});

describe("leagueCountLine", () => {
  it("counts leagues, with one league in the singular", () => {
    expect(leagueCountLine(1)).toBe("1 league this season.");
    expect(leagueCountLine(2)).toBe("2 leagues this season.");
    expect(leagueCountLine(14)).toBe("14 leagues this season.");
    expect(leagueCountLine(0)).toBe("0 leagues this season.");
  });
});

describe("memberHomeState", () => {
  it("is unsaved with no handle, whatever else is set", () => {
    expect(memberHomeState({ ...base, handle: null })).toBe("unsaved");
    expect(
      memberHomeState({ ...base, handle: null, leaguesFailed: true }),
    ).toBe("unsaved");
  });

  it("does not call an account that could not be read unsaved", () => {
    const unread = { ...base, handle: null, handleReadFailed: true as const };
    expect(memberHomeState(unread)).toBe("unread");
    expect(leagueCountLineFor(unread)).toBeNull();
  });

  it("keeps a failed handle lookup apart from a failed league request", () => {
    expect(memberHomeState({ ...base, handleLookupFailed: true })).toBe(
      "handle-failed",
    );
    expect(memberHomeState({ ...base, leaguesFailed: true })).toBe(
      "leagues-failed",
    );
  });

  it("never reads a failed league request as an empty list", () => {
    expect(memberHomeState({ ...base, leaguesFailed: true, leagues: [] })).not.toBe(
      "empty",
    );
  });

  it("is empty for an answer with no leagues, and a list otherwise", () => {
    expect(memberHomeState(base)).toBe("empty");
    expect(memberHomeState({ ...base, leagues: [{}] })).toBe("list");
    expect(memberHomeState({ ...base, leagues: [{}, {}] })).toBe("list");
  });
});

describe("leagueCountLineFor", () => {
  it("gives the count for a list and for an empty answer", () => {
    expect(leagueCountLineFor({ ...base, leagues: [{}] })).toBe(
      "1 league this season.",
    );
    expect(leagueCountLineFor({ ...base, leagues: [{}, {}, {}] })).toBe(
      "3 leagues this season.",
    );
    expect(leagueCountLineFor(base)).toBe("0 leagues this season.");
  });

  it("gives nothing when the lookup failed or nothing is saved", () => {
    expect(leagueCountLineFor(null)).toBeNull();
    expect(leagueCountLineFor({ ...base, handle: null })).toBeNull();
    expect(leagueCountLineFor({ ...base, handleLookupFailed: true })).toBeNull();
    expect(leagueCountLineFor({ ...base, leaguesFailed: true })).toBeNull();
  });
});

describe("NO_LEAGUE_LINKS", () => {
  it("is the six links, in order", () => {
    expect(NO_LEAGUE_LINKS.map((l) => [l.label, l.href])).toEqual([
      ["Player rankings", "/rankings"],
      ["Build your own rankings", "/tools/custom-rankings"],
      ["Trade calculator", "/tools/trade-calculator"],
      ["Track a draft that is not on Sleeper", "/my-beacon/draft-tracker"],
      ["Scout a manager", "/tools/manager-pulse"],
      ["All tools", "/tools"],
    ]);
  });
});
