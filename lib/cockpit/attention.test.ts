import { describe, expect, it } from "vitest";
import {
  buildAttentionItems,
  type AttentionInput,
  type AttentionLeague,
} from "./attention";
import { leagueRowHref } from "@/lib/league-links";

// Noon Eastern, Tuesday 2026-11-10.
const NOW = Date.parse("2026-11-10T17:00:00Z");
// Monday night kickoffs, 8:15 PM Eastern.
const KICKOFFS = new Map<number, string>([
  [10, "2026-11-17T01:15:00Z"], // Nov 16, 6 days away
  [11, "2026-11-24T01:15:00Z"], // Nov 23, 13 days away
  [9, "2026-11-12T01:15:00Z"], // Nov 11, 1 day away
]);

function league(
  id: string,
  over: Partial<AttentionLeague> = {},
): AttentionLeague {
  return {
    league_id: id,
    name: `League ${id}`,
    status: "in_season",
    settings: {},
    ...over,
  };
}

const synced = { status: { label: "Contender" } };
// Standings for some league not under test.
const otherSynced = { other: synced };

function build(
  leagues: AttentionLeague[],
  over: Partial<AttentionInput> = {},
) {
  return buildAttentionItems({
    leagues,
    teamStatuses: Object.fromEntries(leagues.map((l) => [l.league_id, synced])),
    teamStatusesFailed: false,
    draftJobLeagueIds: [],
    kickoffs: KICKOFFS,
    phaseLinks: true,
    nowMs: NOW,
    ...over,
  });
}

describe("buildAttentionItems", () => {
  it("is empty with no leagues, and with nothing that needs the reader", () => {
    expect(build([])).toEqual([]);
    expect(
      build([league("1"), league("2", { status: "complete" })], {
        teamStatuses: { "1": synced },
      }),
    ).toEqual([]);
  });

  it("lists a live draft with the draft room when the Draft job shows", () => {
    const [item] = build([league("1", { status: "drafting" })], {
      draftJobLeagueIds: ["1"],
    });
    expect(item).toEqual({
      sleeperLeagueId: "1",
      leagueName: "League 1",
      kind: "draft-live",
      sentence: "The draft is live.",
      detail: "Sleeper lists this league as drafting now.",
      href: "/leagues/1/draft",
      actionLabel: "Open the draft room",
    });
  });

  it("opens the league, at the row's own address, without the Draft job", () => {
    const waiting = league("1", { status: "pre_draft" });
    for (const phaseLinks of [true, false]) {
      const [item] = build([waiting], { phaseLinks });
      expect(item).toMatchObject({
        kind: "draft-soon",
        sentence: "The draft has not started.",
        actionLabel: "Open the league",
        href: leagueRowHref(waiting, null, phaseLinks),
      });
    }
  });

  it("lists a trade deadline within seven days with the Trade Builder", () => {
    const [item] = build([
      league("1", { settings: { trade_deadline: 10 } }),
    ]);
    expect(item).toMatchObject({
      kind: "deadline",
      sentence: "Trade deadline in 6 days.",
      detail: "Trades close when the last game of week 10 ends.",
      href: "/leagues/1/trade-ideas",
      actionLabel: "Open Trade Builder",
    });
  });

  it("leaves out a deadline that is further off, passed, off or unknown", () => {
    const cases: Array<Record<string, number>> = [
      { trade_deadline: 11 },
      { trade_deadline: 99 },
      { trade_deadline: 8 },
      { trade_deadline: 10, disable_trades: 1 },
      {},
    ];
    for (const settings of cases) {
      expect(build([league("1", { settings })])).toEqual([]);
    }
    expect(
      build([league("1", { settings: { trade_deadline: 10 } })], {
        nowMs: Date.parse("2026-11-20T17:00:00Z"),
      }),
    ).toEqual([]);
    expect(
      build([
        league("1", {
          status: "complete",
          settings: { trade_deadline: 10 },
        }),
      ]),
    ).toEqual([]);
  });

  it("says Not checked yet for in-season and playoff leagues with no entry", () => {
    const items = build(
      [
        league("1"),
        league("2", { status: "post_season" }),
        league("3"),
        league("4", { status: "complete" }),
      ],
      // An entry with a null status has been checked.
      { teamStatuses: { "3": { status: null } } },
    );
    expect(items.map((i) => [i.sleeperLeagueId, i.kind])).toEqual([
      ["1", "unchecked"],
      ["2", "unchecked"],
    ]);
    expect(items[0]).toMatchObject({ sentence: "Not checked yet." });
    expect(items[0]).not.toHaveProperty("href");
  });

  it("does not call a synced league with a state unchecked", () => {
    const states = ["no-team", "no-projection", "season-over", "waiting-draft"];
    const items = build(
      states.map((_, i) => league(String(i))),
      {
        teamStatuses: Object.fromEntries(
          states.map((kind, i) => [String(i), { status: null, state: { kind } }]),
        ),
      },
    );
    expect(items).toEqual([]);
  });

  it("lists nothing for a chopped-out team, not even a near deadline", () => {
    const chopped = { status: null, state: { kind: "chopped" } };
    expect(
      build([league("1"), league("2", { settings: { trade_deadline: 10 } })], {
        teamStatuses: { "1": chopped, "2": chopped },
      }),
    ).toEqual([]);
  });

  it("lists every league in play when the read answered with nothing", () => {
    const items = build(
      [
        league("1"),
        league("2", { status: "post_season" }),
        league("3", { status: "complete" }),
      ],
      { teamStatuses: {} },
    );
    expect(items.map((i) => [i.sleeperLeagueId, i.kind])).toEqual([
      ["1", "unchecked"],
      ["2", "unchecked"],
    ]);
  });

  it("lists no unchecked league when the standings read failed", () => {
    const items = build(
      [
        league("1"),
        league("2", { status: "post_season" }),
        league("3", { status: "pre_draft" }),
      ],
      { teamStatuses: {}, teamStatusesFailed: true },
    );
    // The other kinds do not depend on the standings.
    expect(items.map((i) => [i.sleeperLeagueId, i.kind])).toEqual([
      ["3", "draft-soon"],
    ]);
  });

  it("orders by kind, then soonest deadline, then name", () => {
    const items = build(
      [
        league("unchecked-b", { name: "B" }),
        league("unchecked-a", { name: "A" }),
        league("soon", { status: "pre_draft" }),
        league("later", { settings: { trade_deadline: 10 } }),
        league("sooner", { settings: { trade_deadline: 9 } }),
        league("live", { status: "drafting" }),
      ],
      { teamStatuses: otherSynced },
    );
    expect(items.map((i) => i.sleeperLeagueId)).toEqual([
      "live",
      "sooner",
      "later",
      "soon",
      "unchecked-a",
      "unchecked-b",
    ]);
  });

  it("gives a league one item, its most urgent", () => {
    const items = build(
      [league("1", { settings: { trade_deadline: 10 } })],
      { teamStatuses: otherSynced },
    );
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("deadline");
  });
});
