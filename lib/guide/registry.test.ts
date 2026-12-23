/**
 * Guide page matching. The matcher list is order-sensitive (most specific
 * first), so adding an entry in the wrong place silently re-points another
 * page's guide.
 */

import { describe, expect, it } from "vitest";
import { resolveGuidePageKey } from "./registry";

describe("resolveGuidePageKey", () => {
  it("matches the tool pages, most specific first", () => {
    expect(resolveGuidePageKey("/tools/league-pulse")).toBe("league-pulse");
    expect(resolveGuidePageKey("/tools/faab")).toBe("faab");
    expect(resolveGuidePageKey("/tools")).toBe("tools");
  });

  it("matches the rest of the site", () => {
    expect(resolveGuidePageKey("/rankings")).toBe("rankings");
    expect(resolveGuidePageKey("/players/brock-purdy-6813")).toBe("player-profile");
    expect(resolveGuidePageKey("/leagues/123")).toBe("league-overview");
    expect(resolveGuidePageKey("/leagues/123/transactions")).toBe("league-transactions");
    expect(resolveGuidePageKey("/leagues/123/trade-ideas")).toBe("league-trade-ideas");
    expect(resolveGuidePageKey("/leagues/123/positional-war")).toBe("league-positional-war");
    expect(resolveGuidePageKey("/leagues/123/teams/4")).toBe("league-team");
    expect(resolveGuidePageKey("/games/signal-scout")).toBe("signal-scout");
    expect(resolveGuidePageKey("/my-beacon")).toBe("dashboard");
    expect(resolveGuidePageKey("/")).toBe("home");
  });

  it("resolves nothing for a path with no guide page", () => {
    expect(resolveGuidePageKey("/login")).toBeNull();
    expect(resolveGuidePageKey("/somehandle")).toBeNull();
    expect(resolveGuidePageKey("/u/somehandle")).toBeNull();
  });

  it("keeps a league section route off the league-overview catch", () => {
    // league-overview matches /leagues/[anything] with no further segment, so
    // a new section route added BELOW it in the list would resolve to the
    // overview's guide instead of its own. This is that guard.
    expect(resolveGuidePageKey("/leagues/123/trade-ideas?mode=build")).toBe("league-trade-ideas");
    expect(resolveGuidePageKey("/leagues/123/positional-war/")).toBe("league-positional-war");
    // A section route with no guide page still resolves to nothing rather than
    // borrowing the overview's.
    expect(resolveGuidePageKey("/leagues/123/matchups")).toBeNull();
  });

  it("ignores a trailing slash and a query string", () => {
    expect(resolveGuidePageKey("/tools/league-pulse/")).toBe("league-pulse");
    expect(resolveGuidePageKey("/tools/league-pulse?tab=teams")).toBe("league-pulse");
  });
});
