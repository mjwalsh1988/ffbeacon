import { describe, expect, it } from "vitest";
import {
  nextPickNoForSeat,
  pickLabel,
  picksUntilSeat,
  roundDirection,
  roundForPick,
  seatForRoomPick,
  totalPicks,
} from "./order";
import type { DraftOrderType } from "./types";

const NONE: ReadonlySet<number> = new Set();

/** The seats of rounds 1 to 5, one array per round. */
function table(teams: number, order: DraftOrderType): number[][] {
  return Array.from({ length: 5 }, (_, round) =>
    Array.from({ length: teams }, (_, i) => seatForRoomPick(round * teams + i + 1, teams, order)),
  );
}

describe.each([10, 12, 14, 16])("%i team pick tables", (teams) => {
  const up = Array.from({ length: teams }, (_, i) => i + 1);
  const down = [...up].reverse();

  it("snake alternates", () => {
    expect(table(teams, "snake")).toEqual([up, down, up, down, up]);
  });

  it("third round reversal repeats round 2 and then alternates", () => {
    expect(table(teams, "snake_3rr")).toEqual([up, down, down, up, down]);
  });

  it("linear never reverses", () => {
    expect(table(teams, "linear")).toEqual([up, up, up, up, up]);
  });

  it("finds each seat's next pick consistently with the table", () => {
    for (const order of ["snake", "snake_3rr", "linear"] as const) {
      for (let seat = 1; seat <= teams; seat += 1) {
        for (let from = 1; from <= teams * 5; from += 1) {
          const next = nextPickNoForSeat(seat, from, teams, 5, order, NONE);
          let expected: number | null = null;
          for (let pick = from; pick <= teams * 5; pick += 1) {
            if (seatForRoomPick(pick, teams, order) === seat) {
              expected = pick;
              break;
            }
          }
          expect(next).toBe(expected);
        }
      }
    }
  });
});

describe("pick naming", () => {
  it("labels a pick by round and overall number", () => {
    expect(pickLabel(19, 12)).toEqual({
      round: 2,
      pickInRound: 7,
      short: "R2.07",
      overall: "pick 19 overall",
    });
    expect(pickLabel(24, 12).short).toBe("R2.12");
    expect(roundForPick(25, 12)).toBe(3);
    expect(totalPicks(16, 30)).toBe(480);
  });

  it("counts picks until a seat is up", () => {
    // Seat 12 of 12 picks last in round 1, then first in rounds 2 and 3 with 3RR.
    expect(picksUntilSeat(12, 12, 12, 20, "snake_3rr", NONE)).toBe(0);
    expect(picksUntilSeat(12, 14, 12, 20, "snake_3rr", NONE)).toBe(11);
    expect(picksUntilSeat(1, 1, 12, 20, "snake", NONE)).toBe(0);
    expect(picksUntilSeat(1, 2, 12, 1, "snake", NONE)).toBeNull();
    expect(picksUntilSeat(13, 1, 12, 20, "snake", NONE)).toBeNull();
  });

  it("skips picks already made after an earlier one was removed", () => {
    // Picks 1 to 30 were made, then the owner removed pick 10.
    const made = new Set(Array.from({ length: 30 }, (_, i) => i + 1).filter((n) => n !== 10));
    // Seat 11 owns picks 11 and 14, both made, then pick 35 in round 3.
    expect(nextPickNoForSeat(11, 10, 12, 20, "snake", made)).toBe(35);
    // Still open before it: 10, 31, 32, 33 and 34.
    expect(picksUntilSeat(11, 10, 12, 20, "snake", made)).toBe(5);
    expect(picksUntilSeat(10, 10, 12, 20, "snake", made)).toBe(0);
    // Once pick 10 is filled again seat 10 owns 15 (made), then 34.
    made.add(10);
    expect(nextPickNoForSeat(10, 10, 12, 20, "snake", made)).toBe(34);
    expect(picksUntilSeat(10, 31, 12, 20, "snake", made)).toBe(3);
    expect(nextPickNoForSeat(11, 1, 12, 2, "snake", made)).toBeNull();
  });

  it("reports direction and the third round reversal", () => {
    expect(roundDirection(1, "snake")).toEqual({ direction: "left_to_right", thirdRoundReversal: false });
    expect(roundDirection(3, "snake")).toEqual({ direction: "left_to_right", thirdRoundReversal: false });
    expect(roundDirection(3, "snake_3rr")).toEqual({ direction: "right_to_left", thirdRoundReversal: true });
    expect(roundDirection(5, "snake_3rr")).toEqual({ direction: "right_to_left", thirdRoundReversal: false });
    expect(roundDirection(2, "linear")).toEqual({ direction: "left_to_right", thirdRoundReversal: false });
  });
});
