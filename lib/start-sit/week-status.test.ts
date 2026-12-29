import { describe, expect, it } from "vitest";
import {
  designationWords,
  lastMissedWeek,
  pendingCondition,
  pendingStatusFacts,
  totalsNote,
  weekStatus,
} from "./week-status";

const base = { availability: "projected", points: 11.4, gameStarted: false };

describe("weekStatus", () => {
  it.each(["Out", "Doubtful", "Questionable", "IR", "PUP", "NA", "DNR", "Sus", "COV"])(
    "is pending for %s with a published projection",
    (injuryStatus) => expect(weekStatus({ ...base, injuryStatus })).toBe("pending"),
  );

  it("is ruled out whenever the week is stored as out", () => {
    expect(weekStatus({ ...base, injuryStatus: "Out", availability: "out" })).toBe("ruled-out");
    expect(weekStatus({ ...base, injuryStatus: null, availability: "out" })).toBe("ruled-out");
  });

  it("is clear with no designation, or one with no words", () => {
    expect(weekStatus({ ...base, injuryStatus: null })).toBe("clear");
    expect(weekStatus({ ...base, injuryStatus: "Probable" })).toBe("clear");
  });

  it("is not pending without a projection above zero", () => {
    expect(weekStatus({ ...base, injuryStatus: "Out", points: null })).toBe("clear");
    expect(weekStatus({ ...base, injuryStatus: "Out", points: 0 })).toBe("clear");
  });

  it("is not pending once the game has started", () => {
    expect(weekStatus({ ...base, injuryStatus: "Out", gameStarted: true })).toBe("clear");
  });
});

describe("lastMissedWeek", () => {
  const week = (n: number, missed: boolean) => ({ week: n, projected: 10, actual: missed ? null : 9, missed });

  it("names the last finished week only when he missed it", () => {
    expect(lastMissedWeek({ season: 2026, weeks: [week(16, true), week(15, false)] }, 2026)).toBe(16);
    expect(lastMissedWeek({ season: 2026, weeks: [week(15, true), week(16, false)] }, 2026)).toBeNull();
  });

  it("is null for a week still waiting on stats, another season, and no weeks", () => {
    const waiting = { week: 16, projected: 10, actual: null, missed: false };
    expect(lastMissedWeek({ season: 2026, weeks: [week(15, true), waiting] }, 2026)).toBeNull();
    expect(lastMissedWeek({ season: 2025, weeks: [week(18, true)] }, 2026)).toBeNull();
    expect(lastMissedWeek({ season: 2026, weeks: [] }, 2026)).toBeNull();
    expect(lastMissedWeek(null, 2026)).toBeNull();
  });
});

describe("the words", () => {
  it("states one fact per sentence, and a missed week only when there is one", () => {
    expect(pendingStatusFacts({ injuryStatus: "Out", week: 17, missedWeek: 16 })).toEqual([
      "Listed Out.",
      "Missed Week 16.",
      "Week 17 status not confirmed.",
    ]);
    expect(pendingStatusFacts({ injuryStatus: "Questionable", week: 17, missedWeek: null })).toEqual([
      "Listed Questionable.",
      "Week 17 status not confirmed.",
    ]);
    expect(designationWords("IR")).toBe("On injured reserve");
  });

  const player = (name: string, injuryStatus: string | null) => ({ name, injuryStatus, pending: injuryStatus !== null });

  it.each([
    [
      [player("Harold Fannin Jr.", "Out"), player("Josh Jacobs", null)],
      "Fannin is listed Out and not confirmed for Week 17; this assumes Fannin plays.",
    ],
    [
      [player("Brian Robinson Jr.", "IR"), player("Bijan Robinson", null)],
      "Brian Robinson Jr. is on injured reserve and not confirmed for Week 17; this assumes Brian Robinson Jr. plays.",
    ],
    [
      [player("Chase Brown", "Out"), player("Kyren Williams", "Questionable")],
      "Brown (listed Out) and Williams (listed Questionable) are not confirmed for Week 17; this assumes both play.",
    ],
    [
      [player("KC Concepcion Jr.", "Doubtful"), player("Josh Jacobs", null), player("Alvin Kamara", null)],
      "KC Concepcion Jr. is listed Doubtful and not confirmed for Week 17; this assumes KC Concepcion Jr. plays.",
    ],
  ])("builds the condition %#", (board, sentence) => {
    expect(pendingCondition(board, 17)).toBe(sentence);
    expect(sentence).not.toContain("..");
  });

  it("has no condition when nobody is pending", () => {
    expect(pendingCondition([player("Josh Jacobs", null)], 17)).toBeNull();
  });
});

describe("more than three pending players", () => {
  const board = (n: number) => [
    ...Array.from({ length: n }, (_, i) => ({ name: `Player ${i}`, injuryStatus: "Questionable", pending: true })),
    { name: "Healthy", injuryStatus: null, pending: false },
  ];

  it("counts them, so what is assumed is never cut off", () => {
    expect(pendingCondition(board(3), 17)).toContain("Player 0 (listed Questionable), Player 1");
    expect(pendingCondition(board(5), 17)).toBe(
      "5 of these players are not confirmed for Week 17; this assumes all of them play.",
    );
  });
});

describe("totalsNote", () => {
  const week = (points: number) => ({
    week: 17,
    points,
    rawPoints: 12,
    sigma: 4,
    opponent: "BAL",
    opponentMultiplier: 1,
  });
  const at = (points: number) => ({ weeks: [week(points)], ifActive: { nextWeek: week(12), perGame: 12 } });

  it("says how the totals count the week", () => {
    expect(totalsNote("Sam Test", at(0))).toBe(
      "The rest of season and per game figures count Week 17 as 0 points while Sam Test's status is not confirmed.",
    );
    expect(totalsNote("Sam Test", at(10.8))).toBe(
      "The rest of season and per game figures count Week 17 at a reduced figure while Sam Test's status is not confirmed.",
    );
  });

  it("says nothing when there is no difference or nobody is pending", () => {
    expect(totalsNote("Sam Test", at(12))).toBeNull();
    expect(totalsNote("Sam Test", { weeks: [week(0)] })).toBeNull();
    expect(totalsNote("Sam Test", null)).toBeNull();
  });
});
