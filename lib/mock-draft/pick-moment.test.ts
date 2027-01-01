import { describe, expect, it } from "vitest";
import { player, taken } from "@/components/mock-draft/draft/draft-fixtures";
import { momentFor, momentKicker, ownPickWords, stealFacts } from "./pick-moment";
import { judgePick, judgePicks } from "./pick-value";
import type { RoomPick, Seat } from "./types";

const seat = (n: number, over: Partial<Seat> = {}): Seat => ({
  seat: n,
  occupant: "member",
  displayName: `P${n}`,
  teamName: `Team ${n}`,
  badge: null,
  cpuPlan: null,
  resolvedCpuPlan: null,
  autopick: false,
  lastSeenAt: null,
  ...over,
});
const seats = [seat(1), seat(2), seat(3, { occupant: "computer" })];
/** Forty picks near their rank, then the ones under test. */
const base = Array.from({ length: 40 }, (_, i) => taken(player(i + 1), i + 1, 3));
const at = (pickNo: number, rank: number, seatNo: number, over: Partial<RoomPick> = {}) =>
  ({ ...taken(player(rank + 500, { overallRank: rank, position: "WR" }), pickNo, seatNo), ...over }) as RoomPick;
const ask = (extra: RoomPick[], over: Partial<Parameters<typeof momentFor>[0]> = {}) => {
  const picks = [...base, ...extra];
  return momentFor({ picks, afterSeq: 40, mySeat: 1, isOwner: false, myTurn: false, seats, judged: judgePicks(picks), ...over });
};

describe("momentFor", () => {
  it("gives the reader a panel for a steal they chose, by the shared rule", () => {
    expect(ask([at(41, 30, 1)])).toMatchObject({ mine: true, panel: true, title: "Nice pick" });
    expect(ask([at(41, 2, 1)])).toMatchObject({ panel: true, title: "Robbery" });
    expect(ask([at(41, 41, 1)])).toMatchObject({ mine: true, panel: false, title: null });
  });
  it("keeps to the strip when autopick chose, or the reader is on the clock again", () => {
    expect(ask([at(41, 2, 1, { madeBy: "timer" })])).toMatchObject({ panel: false, title: "Robbery" });
    expect(ask([at(41, 2, 1)], { myTurn: true })).toMatchObject({ panel: false, title: "Robbery" });
  });
  it("shows another person's steal, never a computer's, and not on the reader's turn", () => {
    expect(ask([at(41, 2, 2)])).toMatchObject({ mine: false, panel: false, title: "Robbery" });
    expect(ask([at(41, 2, 3)])).toBeNull();
    expect(ask([at(41, 2, 2, { madeBy: "timer" })])).toBeNull();
    expect(ask([at(41, 41, 2)])).toBeNull();
    expect(ask([at(41, 2, 2)], { myTurn: true })).toBeNull();
  });
  it("is silent for picks already seen and for one the owner changed", () => {
    expect(ask([at(41, 2, 1)], { afterSeq: 41 })).toBeNull();
    expect(ask([at(5, 2, 1, { seq: 41, changed: true })])).toBeNull();
  });
});

describe("the words", () => {
  const pick = at(41, 30, 1);
  const found = judgePick({ place: 41, overallRank: 30, adpPlace: 20 });

  it("gives the first three facts there are", () => {
    const entry = player(530, { position: "WR", positionRank: 14 });
    expect(stealFacts(pick, found, [pick], entry, 20)).toEqual([
      "Ranked 30th. 40 ranked players went before him.",
      "Usually goes about 20th.",
      "WR14, and the 1st wide receiver taken.",
    ]);
    expect(stealFacts(pick, found, [pick], { ...entry, positionRank: null as never }, null)).toEqual([
      "Ranked 30th. 40 ranked players went before him.",
      "Finished WR530 in 2026, 24.8 a game.",
    ]);
    expect(stealFacts(pick, found, [pick], null, null)).toHaveLength(1);
  });
  it("says who made the pick and what he is to the team", () => {
    const moment = ask([pick])!;
    expect(momentKicker(moment, "Team 1", false)).toBe("You drafted");
    expect(momentKicker({ ...moment, mine: false }, "Team 2", false)).toBe("Team 2 drafted");
    const byOwner = { ...moment, pick: { ...pick, madeBy: "owner" as const } };
    expect(momentKicker(byOwner, "Team 1", true)).toBe("You drafted");
    expect(momentKicker(byOwner, "Team 1", false)).toBe("The room owner drafted");
    expect(ownPickWords(pick, [pick], "4.05")).toBe("Your WR1. Pick 4.05.");
  });
});
