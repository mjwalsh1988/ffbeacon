/**
 * Characterization of which roster calculateAcrossLeagues prices for the
 * reader (cockpit spec Part 4.3, merge M2). Written at the function's own
 * boundary: a stand-in Supabase client and a mocked single-league calculator.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/faab/league-faab", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { calculateLeagueFaab: step("calculateLeagueFaab") };
});

import { fn, kit } from "@/test/tool-action-kit";
import { calculateAcrossLeagues } from "./multi-league";
import type { FaabSettings } from "./types";

type Client = Parameters<typeof calculateAcrossLeagues>[0];

function run(sleeperUserId = "sid-1") {
  return calculateAcrossLeagues(kit.admin as unknown as Client, {
    sleeperLeagueIds: ["L1"],
    sleeperUserId,
    candidateSleeperId: "4046",
    needLevel: "medium",
    settings: {} as FaabSettings,
  });
}

function seed(rosters: Array<Record<string, unknown>>) {
  kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1", name: "Home league" }];
  kit.tables.rosters = rosters.map((r) => ({ league_id: "row1", ...r }));
  fn("calculateLeagueFaab").mockResolvedValue({
    ok: true,
    report: { availability: "available", rosteredBy: null, marginal: null },
  });
}

function pricedRosterId() {
  const call = fn("calculateLeagueFaab").mock.calls[0] as [unknown, { sleeperRosterId: number }];
  return call[1].sleeperRosterId;
}

beforeEach(() => {
  vi.restoreAllMocks();
  kit.reset();
});

describe("calculateAcrossLeagues, which roster is the reader's", () => {
  it("prices the FIRST matching row when the reader owns one roster and co-owns another", async () => {
    seed([
      { sleeper_roster_id: 5, owner_user_id: "other", co_owners: ["x"] },
      { sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null },
      { sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: ["sid-1"] },
    ]);
    const outcome = await run();
    expect(pricedRosterId()).toBe(3);
    expect(outcome.rows.map((r) => r.status)).toEqual(["ok"]);
  });

  it("goes by row order, not by owner before co-owner", async () => {
    seed([
      { sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: [9, "sid-1"] },
      { sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null },
    ]);
    await run();
    expect(pricedRosterId()).toBe(7);
  });

  it("reports the league as an error, unpriced, when no held roster is the reader's", async () => {
    seed([
      { sleeper_roster_id: 2, owner_user_id: "someone", co_owners: "sid-1" },
      { sleeper_roster_id: 4, owner_user_id: null, co_owners: [{ id: "sid-1" }] },
    ]);
    const outcome = await run();
    expect(fn("calculateLeagueFaab")).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      notChecked: 0,
      rows: [
        {
          sleeperLeagueId: "L1",
          leagueName: "Home league",
          status: "error",
          report: null,
          rosteredBy: null,
          message: "We could not find your team in this league.",
        },
      ],
    });
  });

  it("reads the rosters with these columns", async () => {
    seed([{ sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null }]);
    await run();
    expect(kit.queriesOf("rosters")).toEqual([
      {
        table: "rosters",
        select: "sleeper_roster_id, owner_user_id, co_owners",
        filters: [["eq", "league_id", "row1"]],
        order: null,
        range: null,
      },
    ]);
  });
});
