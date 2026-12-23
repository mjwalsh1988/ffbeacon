/**
 * The league link builders (cockpit merge M7). Each row is a string a page
 * built by hand before the merge, and the builder call that now produces it.
 * A file moved onto the builders adds its rows to the table for its shapes.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freeAgentLeagueHref } from "@/lib/free-agent-league-href";
import {
  leagueSectionHref,
  leagueOpenHref,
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
const saved: SleeperViewer = {
  ...viaLink,
  sleeperUserId: "77",
  source: "saved",
};

/** The hand-written ternary many pages carried, as it was. */
const byHand = (path: string, u: string | null) =>
  u
    ? `${path}${path.includes("?") ? "&" : "?"}username=${encodeURIComponent(u)}`
    : path;

describe("withUsername", () => {
  it("is the one function, re-exported from its old home", () => {
    expect(withUsernameFromSchedule).toBe(withUsername);
  });

  it("leaves the path alone with no handle", () => {
    expect(withUsername("/leagues/1", null)).toBe("/leagues/1");
    expect(withUsername("/leagues/1?tab=teams", "")).toBe(
      "/leagues/1?tab=teams",
    );
  });

  it("appends with ? or & and encodes the handle", () => {
    expect(withUsername("/leagues/1", "a b")).toBe("/leagues/1?username=a%20b");
    expect(withUsername("/leagues/1?tab=teams", "a&b")).toBe(
      "/leagues/1?tab=teams&username=a%26b",
    );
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
    "/game-plan?roster=2",
    "/teams/7",
    "/matchups/15/2",
    "/matchups?view=week&week=15",
    "/lineups?roster=2&week=15",
  ];

  it("builds the clean address", () => {
    for (const rest of RESTS)
      expect(leaguePath(ID, rest)).toBe(`/leagues/${ID}${rest}`);
    expect(leaguePath(ID)).toBe(`/leagues/${ID}`);
  });

  it("gives the string the hand-written ternaries gave, with and without a handle", () => {
    for (const rest of RESTS) {
      for (const u of [null, "mjwalsh", "some.one-else_9", "odd name&x"]) {
        expect(leagueHref(ID, rest, u), `${rest} ${u}`).toBe(
          byHand(`/leagues/${ID}${rest}`, u),
        );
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
    expect(leagueHrefWithParams(ID, "/transactions", params)).toBe(
      `/leagues/${ID}/transactions`,
    );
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
      const segment = tab === "blueprint" ? "game-plan" : tab;
      expect(leagueTabHref(ID, tab, null)).toBe(`/leagues/${ID}/${segment}`);
      expect(leagueTabHref(ID, tab, saved)).toBe(`/leagues/${ID}/${segment}`);
      expect(leagueTabHref(ID, tab, viaLink)).toBe(
        `/leagues/${ID}/${segment}?username=some.one-else_9`,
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
    expect(leagueTabHref(ID, "trade", null)).toBe(
      `/leagues/${ID}/trade-ideas?mode=build`,
    );
    expect(leagueTabHref(ID, "trade", saved)).toBe(
      `/leagues/${ID}/trade-ideas?mode=build`,
    );
    expect(leagueTabHref(ID, "trade", viaLink)).toBe(
      `/leagues/${ID}/trade-ideas?mode=build&username=some.one-else_9`,
    );
  });
});

/*
 * M7, the file by file move. One row per hand-built link that moved onto the
 * builders: the string the file wrote before the move, spelled out on the
 * right, against the builder call the file makes now. Handles used: none,
 * a plain one, and one that needs encoding.
 */
const HANDLES: (string | null)[] = [null, "mjwalsh", "a b&c"];

describe("M7 rows, league pages one", () => {
  // ROWS-A
  type RowA = [
    string,
    (u: string | null) => string,
    (u: string | null) => string,
  ];
  const rowsA: RowA[] = [
    [
      "game-plan/page.tsx league crumb",
      (u) => withUsernameFromSchedule(`/leagues/${ID}`, u),
      (u) => leagueHref(ID, "", u),
    ],
    [
      "game-plan/page.tsx canonical",
      () => `/leagues/${ID}/game-plan?roster=${7}`,
      () => leaguePath(ID, `/game-plan?roster=${7}`),
    ],
    [
      "decisions/page.tsx league crumb",
      (u) =>
        u
          ? `/leagues/${ID}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "decisions/page.tsx copy link",
      () => `/leagues/${ID}/decisions`,
      () => leaguePath(ID, "/decisions"),
    ],
    [
      "decisions/page.tsx page link",
      (u) =>
        u
          ? `/leagues/${ID}/decisions?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/decisions`,
      (u) => leagueHref(ID, "/decisions", u),
    ],
    [
      "leaderboards/page.tsx league crumb",
      (u) => withUsernameFromSchedule(`/leagues/${ID}`, u),
      (u) => leagueHref(ID, "", u),
    ],
    [
      "leaderboards/page.tsx copy link",
      () => `/leagues/${ID}/leaderboards`,
      () => leaguePath(ID, "/leaderboards"),
    ],
    [
      "leaderboards/page.tsx page link, season view",
      (u) =>
        withUsernameFromSchedule(
          `/leagues/${ID}/leaderboards${false ? `?week=${5}` : ""}`,
          u,
        ),
      (u) => leagueHref(ID, `/leaderboards${false ? `?week=${5}` : ""}`, u),
    ],
    [
      "leaderboards/page.tsx page link, week view",
      (u) =>
        withUsernameFromSchedule(
          `/leagues/${ID}/leaderboards${true ? `?week=${5}` : ""}`,
          u,
        ),
      (u) => leagueHref(ID, `/leaderboards${true ? `?week=${5}` : ""}`, u),
    ],
    [
      "lineups/page.tsx league crumb",
      (u) => withUsernameFromSchedule(`/leagues/${ID}`, u),
      (u) => leagueHref(ID, "", u),
    ],
    [
      "lineups/page.tsx copy link",
      () => `/leagues/${ID}/lineups`,
      () => leaguePath(ID, "/lineups"),
    ],
    [
      "lineups/page.tsx season-over Decisions link",
      (u) => withUsernameFromSchedule(`/leagues/${ID}/decisions`, u),
      (u) => leagueHref(ID, "/decisions", u),
    ],
    [
      "lineups/page.tsx season-over Matchups link",
      (u) => withUsernameFromSchedule(`/leagues/${ID}/matchups`, u),
      (u) => leagueHref(ID, "/matchups", u),
    ],
    [
      "lineups/page.tsx decisionsHref",
      (u) => withUsernameFromSchedule(`/leagues/${ID}/decisions`, u),
      (u) => leagueHref(ID, "/decisions", u),
    ],
    [
      "matchups/page.tsx league crumb",
      (u) => withUsernameFromSchedule(`/leagues/${ID}`, u),
      (u) => leagueHref(ID, "", u),
    ],
    [
      "matchups/page.tsx copy link",
      () => `/leagues/${ID}/matchups`,
      () => leaguePath(ID, "/matchups"),
    ],
    [
      "matchups/page.tsx matchup card link",
      (u) => withUsernameFromSchedule(`/leagues/${ID}/matchups/${3}/${7}`, u),
      (u) => leagueHref(ID, `/matchups/${3}/${7}`, u),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx league crumb",
      (u) => withUsernameFromSchedule(`/leagues/${ID}`, u),
      (u) => leagueHref(ID, "", u),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx schedule crumb",
      (u) =>
        withUsernameFromSchedule(
          `/leagues/${ID}/matchups?view=week&week=${3}`,
          u,
        ),
      (u) => leagueHref(ID, `/matchups?view=week&week=${3}`, u),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx copy link",
      () => `/leagues/${ID}/matchups/${3}/${7}`,
      () => leaguePath(ID, `/matchups/${3}/${7}`),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx home team season link",
      (u) =>
        withUsernameFromSchedule(
          `/leagues/${ID}/matchups?view=team&roster=${7}`,
          u,
        ),
      (u) => leagueHref(ID, `/matchups?view=team&roster=${7}`, u),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx away team season link",
      (u) =>
        withUsernameFromSchedule(
          `/leagues/${ID}/matchups?view=team&roster=${9}`,
          u,
        ),
      (u) => leagueHref(ID, `/matchups?view=team&roster=${9}`, u),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx page link",
      (u) => withUsernameFromSchedule(`/leagues/${ID}/matchups/${3}/${7}`, u),
      (u) => leagueHref(ID, `/matchups/${3}/${7}`, u),
    ],
    [
      "matchups/[week]/[roster_id]/page.tsx other week link",
      (u) => withUsernameFromSchedule(`/leagues/${ID}/matchups/${4}/${7}`, u),
      (u) => leagueHref(ID, `/matchups/${4}/${7}`, u),
    ],
  ];
  it.each(rowsA)("%s", (_label, before, after) => {
    for (const u of HANDLES) expect(after(u)).toBe(before(u));
  });
});

describe("M7 rows, league pages two", () => {
  // ROWS-B
  const R = "7";
  const rowsB: [
    string,
    (u: string | null) => string,
    (u: string | null) => string,
  ][] = [
    [
      "[league_id]/page.tsx teams link",
      (u) => {
        const carry = u ? `username=${encodeURIComponent(u)}` : "";
        return `/leagues/${ID}?tab=teams${carry ? `&${carry}` : ""}`;
      },
      (u) => leagueHref(ID, "?tab=teams", u),
    ],
    ...(
      [
        ["transactions", "/transactions"],
        ["power-pulse", "/power-pulse"],
        ["trade-ideas", "/trade-ideas"],
        ["matchups", "/matchups"],
        ["positional-war", "/positional-war"],
      ] as const
    ).map(
      ([name, rest]): [
        string,
        (u: string | null) => string,
        (u: string | null) => string,
      ] => [
        `[league_id]/page.tsx ${name} link`,
        (u) => {
          const carry = u ? `username=${encodeURIComponent(u)}` : "";
          return `/leagues/${ID}${rest}${carry ? `?${carry}` : ""}`;
        },
        (u) => leagueHref(ID, rest, u),
      ],
    ),
    [
      "[league_id]/page.tsx copyHref",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "[league_id]/page.tsx share pageHref",
      (u) =>
        u
          ? `/leagues/${ID}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "[league_id]/page.tsx activity basePath",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "[league_id]/page.tsx sign-in returnPath",
      () => `/leagues/${ID}?tab=teams`,
      () => leaguePath(ID, "?tab=teams"),
    ],
    ...(
      [
        [{ username: true, source: false }, "handle only"],
        [{ username: false, source: true }, "source only"],
        [{ username: true, source: true }, "handle and source"],
        [{ username: false, source: false }, "neither"],
      ] as const
    ).map(
      ([has, label]): [
        string,
        (u: string | null) => string,
        (u: string | null) => string,
      ] => [
        `[league_id]/page.tsx legacy transactions redirect, ${label}`,
        (u) => {
          const qs = new URLSearchParams();
          if (has.username && u) qs.set("username", u);
          if (has.source) qs.set("source", "ktc dyn");
          const s = qs.toString();
          return `/leagues/${ID}/transactions${s ? `?${s}` : ""}`;
        },
        (u) => {
          const qs = new URLSearchParams();
          if (has.username && u) qs.set("username", u);
          if (has.source) qs.set("source", "ktc dyn");
          return leagueHrefWithParams(ID, "/transactions", qs);
        },
      ],
    ),
    [
      "positional-war/page.tsx league crumb",
      (u) =>
        u
          ? `/leagues/${ID}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "positional-war/page.tsx copyHref",
      () => `/leagues/${ID}/positional-war`,
      () => leaguePath(ID, "/positional-war"),
    ],
    [
      "positional-war/page.tsx share pageHref",
      (u) =>
        u
          ? `/leagues/${ID}/positional-war?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/positional-war`,
      (u) => leagueHref(ID, "/positional-war", u),
    ],
    [
      "power-pulse/page.tsx league crumb",
      (u) =>
        u
          ? `/leagues/${ID}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "power-pulse/page.tsx copyHref",
      () => `/leagues/${ID}/power-pulse`,
      () => leaguePath(ID, "/power-pulse"),
    ],
    [
      "power-pulse/page.tsx share pageHref",
      (u) =>
        u
          ? `/leagues/${ID}/power-pulse?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/power-pulse`,
      (u) => leagueHref(ID, "/power-pulse", u),
    ],
    [
      "power-pulse/page.tsx explore Positional WAR link",
      (u) =>
        u
          ? `/leagues/${ID}/positional-war?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/positional-war`,
      (u) => leagueHref(ID, "/positional-war", u),
    ],
    [
      "review/page.tsx canonical",
      () => `/leagues/${ID}/review?roster=${R}`,
      () => leaguePath(ID, `/review?roster=${R}`),
    ],
    [
      "review/page.tsx league crumb",
      (u) => withUsernameFromSchedule(`/leagues/${ID}`, u),
      (u) => leagueHref(ID, "", u),
    ],
    [
      "review/page.tsx blueprint link",
      (u) =>
        withUsernameFromSchedule(`/leagues/${ID}/game-plan?roster=${R}`, u),
      (u) => leagueHref(ID, `/game-plan?roster=${R}`, u),
    ],
    [
      "teams/[roster_id]/page.tsx league crumb",
      (u) =>
        u
          ? `/leagues/${ID}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "teams/[roster_id]/page.tsx back to teams (fragment after handle)",
      (u) =>
        u
          ? `/leagues/${ID}?tab=teams&username=${encodeURIComponent(u)}#team-${R}`
          : `/leagues/${ID}?tab=teams#team-${R}`,
      (u) => `${leagueHref(ID, "?tab=teams", u)}#team-${R}`,
    ],
    [
      "teams/[roster_id]/page.tsx copyHref, returnPath and pageHref",
      () => `/leagues/${ID}/teams/${R}`,
      () => leaguePath(ID, `/teams/${R}`),
    ],
    [
      "teams/[roster_id]/page.tsx blueprint link",
      (u) =>
        u
          ? `/leagues/${ID}/game-plan?roster=${R}&username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/game-plan?roster=${R}`,
      (u) => leagueHref(ID, `/game-plan?roster=${R}`, u),
    ],
  ];
  it.each(rowsB)("%s", (_label, before, after) => {
    for (const u of HANDLES) expect(after(u)).toBe(before(u));
  });
});

describe("M7 rows, trades, transactions and team links", () => {
  // ROWS-C
  const R = 7;
  const TX = "9988";
  const PROPOSAL_Q = "roster=7&give=a&get=b";
  const rowsC: [
    string,
    (u: string | null) => string,
    (u: string | null) => string,
  ][] = [
    [
      "trade-ideas/page.tsx league crumb",
      (u) => `/leagues/${ID}${u ? `?username=${encodeURIComponent(u)}` : ""}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "trade-ideas/page.tsx copyHref",
      () => `/leagues/${ID}/trade-ideas`,
      () => leaguePath(ID, "/trade-ideas"),
    ],
    [
      "trade-ideas/page.tsx post season decisions link",
      (u) =>
        `/leagues/${ID}/decisions${u ? `?username=${encodeURIComponent(u)}` : ""}`,
      (u) => leagueHref(ID, "/decisions", u),
    ],
    [
      "trade-ideas/page.tsx post season transactions link",
      (u) =>
        `/leagues/${ID}/transactions${u ? `?username=${encodeURIComponent(u)}` : ""}`,
      (u) => leagueHref(ID, "/transactions", u),
    ],
    [
      "trade-ideas/page.tsx post season matchups link",
      (u) =>
        `/leagues/${ID}/matchups${u ? `?username=${encodeURIComponent(u)}` : ""}`,
      (u) => leagueHref(ID, "/matchups", u),
    ],
    [
      "trade-ideas/page.tsx emptyBuilderHref with source",
      (u) => {
        const qs = new URLSearchParams({ mode: "build", roster: String(R) });
        if (u) qs.set("username", u);
        qs.set("source", "ktc");
        return `/leagues/${ID}/trade-ideas?${qs.toString()}`;
      },
      (u) => {
        const qs = new URLSearchParams({ mode: "build", roster: String(R) });
        if (u) qs.set("username", u);
        qs.set("source", "ktc");
        return leagueHrefWithParams(ID, "/trade-ideas", qs);
      },
    ],
    [
      "trade-ideas/page.tsx emptyBuilderHref without source",
      (u) => {
        const qs = new URLSearchParams({ mode: "build", roster: String(R) });
        if (u) qs.set("username", u);
        return `/leagues/${ID}/trade-ideas?${qs.toString()}`;
      },
      (u) => {
        const qs = new URLSearchParams({ mode: "build", roster: String(R) });
        if (u) qs.set("username", u);
        return leagueHrefWithParams(ID, "/trade-ideas", qs);
      },
    ],
    [
      "trade-ideas/page.tsx retryHref and modeHref prefix",
      () =>
        `/leagues/${ID}/trade-ideas?${PROPOSAL_Q}&strategy=rebuild#trade-evaluation`,
      () =>
        `${leaguePath(ID, "/trade-ideas")}?${PROPOSAL_Q}&strategy=rebuild#trade-evaluation`,
    ],
    [
      "trade-ideas/page.tsx team picker link, mode present",
      (u) => {
        const qs = new URLSearchParams({ roster: String(R) });
        qs.set("mode", "build");
        if (u) qs.set("username", u);
        return `/leagues/${ID}/trade-ideas?${qs.toString()}`;
      },
      (u) => {
        const qs = new URLSearchParams({ roster: String(R) });
        qs.set("mode", "build");
        if (u) qs.set("username", u);
        return leagueHrefWithParams(ID, "/trade-ideas", qs);
      },
    ],
    [
      "trade-ideas/page.tsx team picker link, mode absent",
      (u) => {
        const qs = new URLSearchParams({ roster: String(R) });
        if (u) qs.set("username", u);
        return `/leagues/${ID}/trade-ideas?${qs.toString()}`;
      },
      (u) => {
        const qs = new URLSearchParams({ roster: String(R) });
        if (u) qs.set("username", u);
        return leagueHrefWithParams(ID, "/trade-ideas", qs);
      },
    ],
    [
      "transactions/page.tsx league crumb",
      (u) =>
        u
          ? `/leagues/${ID}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}`,
      (u) => leagueHref(ID, "", u),
    ],
    [
      "transactions/page.tsx copyHref and returnPath",
      () => `/leagues/${ID}/transactions`,
      () => leaguePath(ID, "/transactions"),
    ],
    [
      "transactions/page.tsx teamsHref",
      (u) =>
        u
          ? `/leagues/${ID}?tab=teams&username=${encodeURIComponent(u)}`
          : `/leagues/${ID}?tab=teams`,
      (u) => leagueHref(ID, "?tab=teams", u),
    ],
    [
      "transactions/page.tsx pagination buildHref, all params",
      (u) => {
        const params = new URLSearchParams();
        params.set("type", "trade");
        params.set("team", "3");
        params.set("week", "5");
        params.set("source", "ktc");
        if (u) params.set("username", u);
        params.set("offset", "25");
        const qs = params.toString();
        return `/leagues/${ID}/transactions${qs ? `?${qs}` : ""}`;
      },
      (u) => {
        const params = new URLSearchParams();
        params.set("type", "trade");
        params.set("team", "3");
        params.set("week", "5");
        params.set("source", "ktc");
        if (u) params.set("username", u);
        params.set("offset", "25");
        return leagueHrefWithParams(ID, "/transactions", params);
      },
    ],
    [
      "transactions/page.tsx pagination buildHref, no params",
      () => {
        const qs = new URLSearchParams().toString();
        return `/leagues/${ID}/transactions${qs ? `?${qs}` : ""}`;
      },
      () => leagueHrefWithParams(ID, "/transactions", new URLSearchParams()),
    ],
    [
      "trade-ideas/mode-tabs.tsx tab link, all params",
      (u) => {
        const qs = new URLSearchParams();
        qs.set("mode", "build");
        if (u) qs.set("username", u);
        qs.set("source", "ktc");
        qs.set("roster", String(R));
        return `/leagues/${ID}/trade-ideas?${qs.toString()}`;
      },
      (u) => {
        const qs = new URLSearchParams();
        qs.set("mode", "build");
        if (u) qs.set("username", u);
        qs.set("source", "ktc");
        qs.set("roster", String(R));
        return leagueHrefWithParams(ID, "/trade-ideas", qs);
      },
    ],
    [
      "trade-ideas/trade-outcome.tsx guide fallback",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "transaction-filters.tsx buildHref, with params",
      () => {
        const next = new URLSearchParams("week=5&type=trade&team=3");
        return `/leagues/${ID}/transactions${next.toString() ? `?${next}` : ""}`;
      },
      () =>
        leagueHrefWithParams(
          ID,
          "/transactions",
          new URLSearchParams("week=5&type=trade&team=3"),
        ),
    ],
    [
      "transaction-filters.tsx buildHref, empty",
      () => {
        const next = new URLSearchParams();
        return `/leagues/${ID}/transactions${next.toString() ? `?${next}` : ""}`;
      },
      () => leagueHrefWithParams(ID, "/transactions", new URLSearchParams()),
    ],
    [
      "transaction-row.tsx and signal-check-trade-card.tsx tx fragment link",
      () => `/leagues/${ID}/transactions#tx-${TX}`,
      () => `${leaguePath(ID, "/transactions")}#tx-${TX}`,
    ],
    [
      "trade-finder-card.tsx team link",
      (u) => {
        const qs = new URLSearchParams();
        if (u) qs.set("username", u);
        const s = qs.toString();
        return `/leagues/${ID}/teams/${R}${s ? `?${s}` : ""}`;
      },
      (u) => {
        const qs = new URLSearchParams();
        if (u) qs.set("username", u);
        return leagueHrefWithParams(ID, `/teams/${R}`, qs);
      },
    ],
    [
      "team-card.tsx roster page href",
      () => `/leagues/${ID}/teams/${R}`,
      () => leaguePath(ID, `/teams/${R}`),
    ],
    [
      "team-card.tsx blueprint link",
      (u) =>
        u
          ? `/leagues/${ID}/game-plan?roster=${R}&username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/game-plan?roster=${R}`,
      (u) => leagueHref(ID, `/game-plan?roster=${R}`, u),
    ],
    [
      "team-card.tsx footer team page link",
      (u) =>
        u
          ? `/leagues/${ID}/teams/${R}?username=${encodeURIComponent(u)}`
          : `/leagues/${ID}/teams/${R}`,
      (u) => leagueHref(ID, `/teams/${R}`, u),
    ],
    [
      "power-rankings-row.tsx and pulse-rankings-table.tsx team link",
      (u) => {
        const qs = new URLSearchParams({ tab: "teams", roster: String(R) });
        if (u) qs.set("username", u);
        return `/leagues/${ID}?${qs.toString()}`;
      },
      (u) => {
        const qs = new URLSearchParams({ tab: "teams", roster: String(R) });
        if (u) qs.set("username", u);
        return leagueHrefWithParams(ID, "", qs);
      },
    ],
    [
      "league-overview/public-standings.tsx team link",
      (u) => {
        const carry = u ? `?username=${encodeURIComponent(u)}` : "";
        return `/leagues/${ID}/teams/${R}${carry}`;
      },
      (u) => leagueHref(ID, `/teams/${R}`, u),
    ],
  ];
  it.each(rowsC)("%s", (_label, before, after) => {
    for (const u of HANDLES) expect(after(u)).toBe(before(u));
  });
});

describe("M7 rows, shared components", () => {
  // ROWS-D
  const RID = 7;
  const WEEK = 12;
  const NAME = "Fish & Chips";
  const rowsD: [
    string,
    (u: string | null) => string,
    (u: string | null) => string,
  ][] = [
    [
      "bookmark-league-button.tsx bookmark path",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "checkout-form.tsx blueprint link",
      (u) => withUsername(`/leagues/${ID}/game-plan?roster=${RID}`, u),
      (u) => leagueHref(ID, `/game-plan?roster=${RID}`, u),
    ],
    [
      "review-href.ts reviewHref with roster",
      (u) => {
        const params = new URLSearchParams();
        params.set("roster", String(RID));
        params.set("tier", "full");
        return withUsername(`/leagues/${ID}/review?${params.toString()}`, u);
      },
      (u) => {
        const params = new URLSearchParams();
        params.set("roster", String(RID));
        params.set("tier", "full");
        return withUsername(leagueHrefWithParams(ID, "/review", params), u);
      },
    ],
    [
      "review-href.ts reviewHref without roster",
      (u) => {
        const params = new URLSearchParams();
        params.set("tier", "full");
        return withUsername(`/leagues/${ID}/review?${params.toString()}`, u);
      },
      (u) => {
        const params = new URLSearchParams();
        params.set("tier", "full");
        return withUsername(leagueHrefWithParams(ID, "/review", params), u);
      },
    ],
    [
      "review-href.ts reviewSectionHref with roster",
      (u) =>
        `${withUsername(`/leagues/${ID}/game-plan?roster=${RID}`, u)}#review`,
      (u) => `${leagueHref(ID, `/game-plan${`?roster=${RID}`}`, u)}#review`,
    ],
    [
      "review-href.ts reviewSectionHref without roster",
      (u) => `${withUsername(`/leagues/${ID}/game-plan`, u)}#review`,
      (u) => `${leagueHref(ID, `/game-plan${""}`, u)}#review`,
    ],
    [
      "blueprint-controls.tsx roster switch",
      (u) => withUsername(`/leagues/${ID}/game-plan?roster=${RID}`, u),
      (u) => leagueHref(ID, `/game-plan?roster=${RID}`, u),
    ],
    [
      "blueprint-cta.tsx link with roster",
      (u) => withUsername(`/leagues/${ID}/game-plan?roster=${RID}`, u),
      (u) => leagueHref(ID, `/game-plan?roster=${RID}`, u),
    ],
    [
      "blueprint-cta.tsx link without roster",
      (u) => withUsername(`/leagues/${ID}/game-plan`, u),
      (u) => leagueHref(ID, "/game-plan", u),
    ],
    [
      "partners-list.tsx trade ideas link with source",
      (u) => {
        const qs = new URLSearchParams({
          mode: "build",
          with: "3",
          roster: String(RID),
        });
        qs.set("source", "ktc");
        return withUsername(`/leagues/${ID}/trade-ideas?${qs.toString()}`, u);
      },
      (u) => {
        const qs = new URLSearchParams({
          mode: "build",
          with: "3",
          roster: String(RID),
        });
        qs.set("source", "ktc");
        return withUsername(leagueHrefWithParams(ID, "/trade-ideas", qs), u);
      },
    ],
    [
      "partners-list.tsx trade ideas link without source",
      (u) => {
        const qs = new URLSearchParams({
          mode: "build",
          with: "3",
          roster: String(RID),
        });
        return withUsername(`/leagues/${ID}/trade-ideas?${qs.toString()}`, u);
      },
      (u) => {
        const qs = new URLSearchParams({
          mode: "build",
          with: "3",
          roster: String(RID),
        });
        return withUsername(leagueHrefWithParams(ID, "/trade-ideas", qs), u);
      },
    ],
    [
      "range-nav.tsx leaderboardsHref with week",
      (u) => withUsername(`/leagues/${ID}/leaderboards${`?week=${WEEK}`}`, u),
      (u) => leagueHref(ID, `/leaderboards${`?week=${WEEK}`}`, u),
    ],
    [
      "range-nav.tsx leaderboardsHref without week",
      (u) => withUsername(`/leagues/${ID}/leaderboards${""}`, u),
      (u) => leagueHref(ID, `/leaderboards${""}`, u),
    ],
    [
      "team-boards.tsx matchup link",
      (u) => withUsername(`/leagues/${ID}/matchups/${WEEK}/${RID}`, u),
      (u) => leagueHref(ID, `/matchups/${WEEK}/${RID}`, u),
    ],
    [
      "lineup-controls.tsx roster and week",
      (u) => {
        const params = new URLSearchParams();
        params.set("roster", String(RID));
        params.set("week", String(WEEK));
        return withUsername(`/leagues/${ID}/lineups?${params.toString()}`, u);
      },
      (u) => {
        const params = new URLSearchParams();
        params.set("roster", String(RID));
        params.set("week", String(WEEK));
        return withUsername(leagueHrefWithParams(ID, "/lineups", params), u);
      },
    ],
    [
      "matchup-row.tsx matchup link",
      (u) => withUsername(`/leagues/${ID}/matchups/${WEEK}/${RID}`, u),
      (u) => leagueHref(ID, `/matchups/${WEEK}/${RID}`, u),
    ],
    [
      "schedule-controls.tsx week view",
      (u) => {
        const params = new URLSearchParams({ view: "week" });
        params.set("week", String(WEEK));
        return withUsername(`/leagues/${ID}/matchups?${params.toString()}`, u);
      },
      (u) => {
        const params = new URLSearchParams({ view: "week" });
        params.set("week", String(WEEK));
        return withUsername(leagueHrefWithParams(ID, "/matchups", params), u);
      },
    ],
    [
      "schedule-controls.tsx team view",
      (u) => {
        const params = new URLSearchParams({ view: "team" });
        params.set("roster", String(RID));
        return withUsername(`/leagues/${ID}/matchups?${params.toString()}`, u);
      },
      (u) => {
        const params = new URLSearchParams({ view: "team" });
        params.set("roster", String(RID));
        return withUsername(leagueHrefWithParams(ID, "/matchups", params), u);
      },
    ],
    [
      "schedule-controls.tsx team view without roster",
      (u) => {
        const params = new URLSearchParams({ view: "team" });
        return withUsername(`/leagues/${ID}/matchups?${params.toString()}`, u);
      },
      (u) => {
        const params = new URLSearchParams({ view: "team" });
        return withUsername(leagueHrefWithParams(ID, "/matchups", params), u);
      },
    ],
    [
      "team-season.tsx matchup link",
      (u) => withUsername(`/leagues/${ID}/matchups/${WEEK}/${RID}`, u),
      (u) => leagueHref(ID, `/matchups/${WEEK}/${RID}`, u),
    ],
    [
      "league-sign-in-notice.tsx league path",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "league-sign-in-notice.tsx return path",
      () => `${`/leagues/${ID}`}${"/matchups/3/7"}${"?week=3"}`,
      () => leaguePath(ID, `${"/matchups/3/7"}${"?week=3"}`),
    ],
    [
      "league-sign-in-notice.tsx teams link",
      () => `${`/leagues/${ID}`}?tab=teams`,
      () => leaguePath(ID, "?tab=teams"),
    ],
    [
      "league-sign-in-panel.tsx default return path",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "league-view-refused.tsx league path",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "league-switcher.tsx hrefFor with handle and name",
      (u) => {
        const params = new URLSearchParams();
        params.set("tab", "teams");
        if (u) params.set("username", u);
        params.set("name", NAME);
        return `/leagues/${ID}?${params.toString()}`;
      },
      (u) => {
        const params = new URLSearchParams();
        params.set("tab", "teams");
        if (u) params.set("username", u);
        params.set("name", NAME);
        return leagueHrefWithParams(ID, "", params);
      },
    ],
    [
      "manager-pulse/leagues-section.tsx league link",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "defender-tabs.tsx lineups link",
      () => `/leagues/${ID}/lineups`,
      () => leaguePath(ID, "/lineups"),
    ],
    [
      "signal-block.tsx league link",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
  ];
  it.each(rowsD)("%s", (_label, before, after) => {
    for (const u of HANDLES) expect(after(u)).toBe(before(u));
  });
});

describe("M7 rows, tools, lists and lib", () => {
  // ROWS-E
  type Row = [
    string,
    (u: string | null) => string,
    (u: string | null) => string,
  ];
  const WEEK = 7;
  const ROSTER = 4;
  const NAMES: string[] = ["Price Check Army", "A & B's League", "x"];

  const rowsE: Row[] = [
    [
      "app/actions/commerce.ts league review return path",
      () => `/leagues/${ID}/review?roster=${ROSTER}`,
      () => leaguePath(ID, `/review?roster=${ROSTER}`),
    ],
    [
      "app/admin/page.tsx league link",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "app/tools/on-the-clock/draft-complete.tsx league link",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "app/tools/who-should-i-start/market-tab.tsx transactions link",
      () => `/leagues/${ID}/transactions`,
      () => leaguePath(ID, "/transactions"),
    ],
    [
      "lib/cockpit/league-bar.ts league link, plain id",
      () => `/leagues/${encodeURIComponent(ID)}`,
      () => leaguePath(encodeURIComponent(ID)),
    ],
    [
      "lib/cockpit/league-bar.ts league link, id needing encoding",
      () => `/leagues/${encodeURIComponent("a b/c")}`,
      () => leaguePath(encodeURIComponent("a b/c")),
    ],
    [
      "lib/commerce/context.ts blueprint",
      () => `/leagues/${ID}/game-plan?roster=${ROSTER}`,
      () => leaguePath(ID, `/game-plan?roster=${ROSTER}`),
    ],
    [
      "lib/commerce/context.ts overview",
      () => `/leagues/${ID}`,
      () => leaguePath(ID),
    ],
    [
      "lib/commerce/context.ts lineups",
      () => `/leagues/${ID}/lineups?roster=${ROSTER}`,
      () => leaguePath(ID, `/lineups?roster=${ROSTER}`),
    ],
    [
      "lib/commerce/context.ts trade ideas",
      () => `/leagues/${ID}/trade-ideas`,
      () => leaguePath(ID, "/trade-ideas"),
    ],
    [
      "lib/league-activity/writeup.ts transactions path",
      () => `/leagues/${ID}/transactions`,
      () => leaguePath(ID, "/transactions"),
    ],
    [
      "lib/league-activity/writeup.ts matchup path",
      () => `/leagues/${ID}/matchups/${WEEK}/${ROSTER}`,
      () => leaguePath(ID, `/matchups/${WEEK}/${ROSTER}`),
    ],
    [
      "lib/league-activity/writeup.ts team path",
      () => `/leagues/${ID}/teams/${ROSTER}`,
      () => leaguePath(ID, `/teams/${ROSTER}`),
    ],
  ];
  it.each(rowsE)("%s", (_label, before, after) => {
    for (const u of HANDLES) expect(after(u)).toBe(before(u));
  });

  describe("leagueOpenHref against the five hand-built list links", () => {
    // The old string, as every one of the five builders wrote it.
    const withName = (id: string, name: string, u: string | null) => {
      const params = new URLSearchParams();
      if (u) params.set("username", u);
      params.set("name", name);
      return `/leagues/${id}?${params.toString()}`;
    };
    // league-results.tsx: name only when truthy, bare path with neither.
    const resultsOld = (id: string, u: string | null, name: string | null) => {
      const params = new URLSearchParams();
      if (u) params.set("username", u);
      if (name) params.set("name", name);
      const qs = params.toString();
      const base = `/leagues/${id}`;
      return qs ? `${base}?${qs}` : base;
    };

    it.each([
      "lib/free-agent-league-href.ts",
      "components/player-exposure-panel.tsx",
      "components/league-projections-panel.tsx",
      "app/tools/league-pulse/league-detail-sheet.tsx",
    ])("%s, name always set", () => {
      for (const u of HANDLES)
        for (const n of [...NAMES, ""])
          expect(leagueOpenHref(ID, n, u)).toBe(withName(ID, n, u));
      // An empty name was sent as "name=" before and still is.
      expect(leagueOpenHref(ID, "", null)).toBe(`/leagues/${ID}?name=`);
    });

    it("app/tools/league-pulse/league-results.tsx, name optional", () => {
      for (const u of HANDLES)
        for (const n of [...NAMES, "", null])
          expect(leagueOpenHref(ID, n || null, u)).toBe(resultsOld(ID, u, n));
      expect(leagueOpenHref(ID, null, null)).toBe(`/leagues/${ID}`);
    });

    it("keeps freeAgentLeagueHref as a one-line wrapper", () => {
      for (const u of HANDLES)
        for (const n of NAMES)
          expect(freeAgentLeagueHref(ID, n, u)).toBe(leagueOpenHref(ID, n, u));
    });
  });
});

describe("which handle the league list links carry", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

  it("League Pulse hands the list the arrival handle, never the display name", () => {
    const src = read("app/tools/league-pulse/page.tsx");
    expect(src).toContain("sleeperUsername={viewerLinkUsername(viewer)}");
    expect(src).not.toContain("sleeperUsername={viewerLabel");
  });

  it("My Beacon league lists carry no handle", () => {
    const src = read("app/my-beacon/sleeper-leagues/page.tsx");
    expect(src.match(/sleeperUsername=\{null\}/g)).toHaveLength(2);
    expect(src).not.toContain("rosterMatchName");
  });
});

describe("leagueSectionHref", () => {
  it("is leagueTabHref for a caller that holds the handle and not a viewer", () => {
    const urlViewer = {
      source: "url",
      username: "a b&c",
    } as unknown as SleeperViewer;
    for (const tab of [
      "overview",
      "teams",
      "matchups",
      "trade-ideas",
      "trade",
      "waivers",
      "blueprint",
    ] as const) {
      expect(leagueSectionHref(ID, tab, null)).toBe(
        tabHrefFromNav(ID, tab, null),
      );
      expect(leagueSectionHref(ID, tab, "a b&c")).toBe(
        tabHrefFromNav(ID, tab, urlViewer),
      );
    }
  });
});
