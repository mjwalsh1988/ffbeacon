import { describe, expect, it } from "vitest";
import {
  buildRookiePickEntries,
  countRookiePicks,
  estimateRookiePickValues,
  nextRookieClassYear,
  numberRookiePicks,
  remainingRookiePicks,
  rookiePickLabel,
  type RookieBucketValue,
} from "./rookie-picks";
import type { RoomPick } from "./types";

function pick(pickNo: number, seq: number, kind: RoomPick["kind"] = "rookie_pick"): RoomPick {
  const record = {
    pickNo,
    round: 1,
    seat: 1,
    seq,
    pickedAt: "2026-12-30T12:00:00.000Z",
    madeBy: "member" as const,
    changed: false,
  };
  if (kind === "rookie_pick") return { ...record, kind, entryId: "r:2027", classYear: 2027 };
  const id = `player-${pickNo}`;
  return {
    ...record,
    kind,
    entryId: `p:${id}`,
    playerId: id,
    name: id,
    position: "RB",
    nflTeam: null,
    overallRank: pickNo,
    value: null,
  };
}

describe("nextRookieClassYear", () => {
  it.each([
    // [UTC instant, expected class]
    ["2027-01-01T05:00:00Z", 2027],
    // December 31 Eastern is past May, so it already points at the next class,
    // the same one January shows. New Year changes nothing.
    ["2027-01-01T04:59:59Z", 2027],
    ["2026-12-30T12:00:00Z", 2027],
    // March 1, when the NFL season rolls over, changes nothing here.
    ["2027-02-28T23:59:59Z", 2027],
    ["2027-03-01T05:00:00Z", 2027],
    ["2027-03-02T12:00:00Z", 2027],
    // April 30 at 11:59:59 PM Eastern daylight time.
    ["2027-05-01T03:59:59Z", 2027],
    // May 1 at midnight Eastern daylight time.
    ["2027-05-01T04:00:00Z", 2028],
    ["2027-12-31T23:00:00Z", 2028],
  ])("%s is class %i", (instant, expected) => {
    expect(nextRookieClassYear(new Date(instant))).toBe(expected);
  });

  it("uses a valid override and ignores a bad one", () => {
    const now = new Date("2027-06-01T12:00:00Z");
    expect(nextRookieClassYear(now, 2027)).toBe(2027);
    expect(nextRookieClassYear(now, null)).toBe(2028);
    expect(nextRookieClassYear(now, 27)).toBe(2028);
    expect(nextRookieClassYear(now, 2027.5)).toBe(2028);
  });
});

describe("rookie pick numbers", () => {
  it("follow the order picks were taken in, not the pick number", () => {
    // Pick 10 was removed and filled again after pick 30, so it is numbered last.
    const picks = [pick(8, 8), pick(9, 9, "player"), pick(10, 31), pick(20, 20)];
    expect(countRookiePicks(picks)).toBe(3);
    expect([...numberRookiePicks(picks, 12)]).toEqual([
      [8, { round: 1, slot: 1 }],
      [20, { round: 1, slot: 2 }],
      [10, { round: 1, slot: 3 }],
    ]);
  });

  it("close up after a removal", () => {
    const numbers = numberRookiePicks([pick(10, 31), pick(20, 20)], 12);
    expect(numbers.get(20)).toEqual({ round: 1, slot: 1 });
    expect(numbers.get(10)).toEqual({ round: 1, slot: 2 });
  });

  it("move to the next rookie round after one per team", () => {
    const picks = Array.from({ length: 13 }, (_, i) => pick(i + 1, i + 1));
    const numbers = numberRookiePicks(picks, 12);
    expect(numbers.get(12)).toEqual({ round: 1, slot: 12 });
    expect(numbers.get(13)).toEqual({ round: 2, slot: 1 });
  });

  it("are said with two digits for the slot", () => {
    expect(rookiePickLabel(2027, { round: 1, slot: 1 })).toBe("2027 1.01");
    expect(rookiePickLabel(2027, { round: 4, slot: 12 })).toBe("2027 4.12");
  });
});

describe("rookie pick entries", () => {
  // 10 teams and 2 rounds: 20 picks. Round 2 has no market value.
  const entries = buildRookiePickEntries(2027, 10, 2, ({ round, slot }) => (round === 1 ? 1000 - slot : null));

  it("list every pick with its value and the one shared entry id", () => {
    expect(entries).toHaveLength(20);
    expect(entries[0]).toEqual({
      kind: "rookie_pick",
      entryId: "r:2027",
      classYear: 2027,
      round: 1,
      slot: 1,
      estimatedValue: 999,
    });
    expect(entries[19]).toMatchObject({ entryId: "r:2027", round: 2, slot: 10, estimatedValue: null });
  });

  it("leave out as many as were taken", () => {
    expect(remainingRookiePicks(entries, 0, 10)).toHaveLength(20);
    const left = remainingRookiePicks([...entries].reverse(), 11, 10);
    expect(left).toHaveLength(9);
    expect(left[0]).toMatchObject({ round: 2, slot: 2 });
    expect(remainingRookiePicks(entries, 20, 10)).toEqual([]);
  });
});

describe("estimated rookie pick values", () => {
  function round(n: number, early: number, mid: number, late: number): RookieBucketValue[] {
    return [
      { round: n, bucket: "early", value: early },
      { round: n, bucket: "mid", value: mid },
      { round: n, bucket: "late", value: late },
    ];
  }
  const all = (buckets: RookieBucketValue[], teams: number, rounds: number) => {
    const valueFor = estimateRookiePickValues(buckets, teams, rounds);
    return buildRookiePickEntries(2027, teams, rounds, valueFor).map((e) => e.estimatedValue);
  };
  const strictlyDown = (values: (number | null)[]) => {
    const present = values.filter((v): v is number => v !== null);
    present.slice(1).forEach((v, i) => expect(v).toBeLessThan(present[i]));
  };

  it("draws straight lines between the middles of the thirds, 12 teams", () => {
    // Thirds are slots 1-4, 5-8, 9-12, middles 2.5, 6.5, 10.5: 250 a slot.
    expect(all(round(1, 4000, 3000, 2000), 12, 1)).toEqual([
      4375, 4125, 3875, 3625, 3375, 3125, 2875, 2625, 2375, 2125, 1875, 1625,
    ]);
  });

  it("smooths the late third into the next round's early third", () => {
    const values = all([...round(1, 4000, 3000, 2000), ...round(2, 1200, 900, 600)], 12, 2);
    // Late 1st sits at pick 10.5 (2000), early 2nd at pick 14.5 (1200): 200 a pick.
    expect(values.slice(10, 16)).toEqual([1900, 1700, 1500, 1300, 1163, 1088]);
    strictlyDown(values);
  });

  it.each([
    // [teams, 1.01, last pick of the round]
    [10, 4429, 1667], // thirds 4, 3, 3
    [14, 4400, 1667], // thirds 5, 5, 4
    [16, 4455, 1600], // thirds 6, 5, 5
  ])("works for %i teams", (teams, first, last) => {
    const values = all(round(1, 4000, 3000, 2000), teams, 1);
    expect(values[0]).toBe(first);
    expect(values[teams - 1]).toBe(last);
    strictlyDown(values);
  });

  it.each([10, 12, 14, 16])("stays strictly decreasing over four rounds with %i teams", (teams) => {
    const values = all(
      [...round(1, 6000, 5000, 4200), ...round(2, 2500, 2000, 1800), ...round(3, 900, 700, 600), ...round(4, 300, 250, 240)],
      teams,
      4,
    );
    expect(values.every((v) => v !== null && v > 0)).toBe(true);
    strictlyDown(values);
  });

  it("forces the order when the stored values are out of order", () => {
    // The early 2nd is worth more than the late 1st.
    strictlyDown(all([...round(1, 4000, 3000, 2000), ...round(2, 2500, 1500, 1000)], 12, 2));
  });

  it("averages an early value below the ones after it instead of dragging them down", () => {
    // 100, 3000, 2000 average to 1700, so the round sits there, not near 100.
    const values = all(round(1, 100, 3000, 2000), 12, 1);
    expect(values[0]).toBe(1700);
    expect(values[11]).toBe(1689);
    strictlyDown(values);
  });

  it("leaves a missing third as null and keeps the rest in order", () => {
    const buckets = round(1, 4000, 3000, 2000).filter((b) => b.bucket !== "mid");
    const values = all(buckets, 12, 1);
    expect(values.slice(4, 8)).toEqual([null, null, null, null]);
    // The line runs from 2.5 (4000) to 10.5 (2000).
    expect(values[3]).toBe(3625);
    expect(values[8]).toBe(2375);
    strictlyDown(values);
  });

  it("leaves a whole missing round null", () => {
    const values = all(round(1, 4000, 3000, 2000), 12, 2);
    expect(values.slice(12)).toEqual(Array(12).fill(null));
    expect(all([], 12, 1)).toEqual(Array(12).fill(null));
  });
});
