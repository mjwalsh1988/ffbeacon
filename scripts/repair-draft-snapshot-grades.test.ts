import { describe, expect, it } from "vitest";
import type { DraftGrade } from "../lib/on-the-clock/draft-grade";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "../lib/on-the-clock/default-settings";
import {
  describeChange,
  isAffected,
  repairSnapshotGrades,
  type StoredSnapshot,
} from "./repair-draft-snapshot-grades";

const SETTINGS = DEFAULT_ON_THE_CLOCK_SETTINGS;

const PLAYERS = [1, 2, 3, 4].map((n) => ({
  playerId: `p${n}`,
  sleeperId: `s${n}`,
  value: 5000 - n * 1000,
  overallRank: n,
  adp: n,
  position: "WR",
  age: 24,
}));

/** Two teams, one round, the second taking a much later player first. */
function inputs(): Omit<StoredSnapshot, "grades"> {
  const pick = (pickNo: number, rosterId: number, n: number) => ({
    pickNo,
    round: 1,
    draftSlot: rosterId,
    rosterId,
    pickedBy: `u${rosterId}`,
    playerId: `p${n}`,
    sleeperPlayerId: `s${n}`,
    firstName: "Player",
    lastName: String(n),
    position: "WR",
    team: null,
    isKeeper: false,
  });
  const team = (rosterId: number) => ({
    rosterId,
    projectedCount: 1,
    startersFilled: 0,
    meanStartingPoints: 0,
    waiverPointsShare: 0,
    waiverFilledSlots: 0,
    starterBeatRate: null,
    weakestSlot: null,
    rank: 1,
  });
  return {
    format_slug: "redraft-ppr",
    board: { players: PLAYERS, pickValues: [] },
    draft: {
      draft: {
        season: "2026",
        draftType: "snake",
        settings: { teams: 2, rounds: 1 },
        slotToRosterId: { "1": 1, "2": 2 },
      },
      picks: [pick(1, 1, 3), pick(2, 2, 1)],
      rosters: [
        { rosterId: 1, ownerId: "u1", players: [] },
        { rosterId: 2, ownerId: "u2", players: [] },
      ],
      users: [],
      tradedPicks: [],
    },
    transactions: [],
    pulse: { weeks: [], slots: ["WR"], teams: [team(1), team(2)] },
  };
}

/** What the current code grades, with the old zero-point lineup score added. */
function damaged(): StoredSnapshot {
  const clean = repairSnapshotGrades({ ...inputs(), grades: seed() }, SETTINGS);
  if (clean.status !== "repair") throw new Error(clean.reason);
  const grades = clean.after.map((g) => ({
    ...g,
    score: 20,
    letter: "F",
    components: [
      ...g.components,
      { key: "lineup", label: "Starting lineup", score: 0, weight: 0.5, evidence: "" },
    ],
  }));
  return { ...inputs(), grades };
}

/** Market scores as the draft above produces them, to start the fixture from. */
function seed(): unknown[] {
  return [
    { rosterId: 1, components: [{ key: "market", score: market(1) }] },
    { rosterId: 2, components: [{ key: "market", score: market(2) }] },
  ];
}

function market(rosterId: number): number {
  const probe = repairSnapshotGrades(
    { ...inputs(), grades: [{ rosterId: 1, components: [] }, { rosterId: 2, components: [] }] },
    SETTINGS,
  );
  if (probe.status !== "skip") throw new Error("expected the probe to be skipped");
  const found = probe.reason.match(new RegExp(`roster ${rosterId} market none to ([\\d.]+)`));
  if (!found) throw new Error(probe.reason);
  return Number(found[1]);
}

const affected = (grades: unknown, weeks: unknown = []) =>
  isAffected({ snapshot_version: 2, weeks, grades });

describe("repair-draft-snapshot-grades", () => {
  it("repairs a row by dropping the lineup score and keeping the market score", () => {
    const row = damaged();
    expect(affected(row.grades)).toBe(true);
    const outcome = repairSnapshotGrades(row, SETTINGS);
    expect(outcome.status).toBe("repair");
    if (outcome.status !== "repair") return;
    expect(outcome.after.map((g) => g.components.map((c) => c.key))).toEqual([["market"], ["market"]]);
    expect(outcome.after.every((g) => g.score !== 20)).toBe(true);
    const lines = describeChange(outcome.before, outcome.after);
    expect(lines[0]).toBe("  components: lineup, market -> market");
    expect(lines[1]).toContain("roster 1: F 20");
  });

  it("skips a row whose market score would move", () => {
    const row = damaged();
    const grades = row.grades as DraftGrade[];
    const first = grades.find((g) => g.rosterId === 1) as DraftGrade;
    first.components[0].score += 1;
    const outcome = repairSnapshotGrades(row, SETTINGS);
    expect(outcome.status).toBe("skip");
    if (outcome.status === "skip") expect(outcome.reason).toContain("roster 1 market");
  });

  it("skips a row whose new grades would still carry a lineup score", () => {
    const row = damaged();
    // With no slots read, the engine does not drop a zero-point lineup.
    (row.pulse as { slots: string[] }).slots = [];
    const outcome = repairSnapshotGrades(row, SETTINGS);
    expect(outcome).toEqual({ status: "skip", reason: "the new grades still carry a lineup score" });
  });

  it("does not select a repaired row again", () => {
    const outcome = repairSnapshotGrades(damaged(), SETTINGS);
    if (outcome.status !== "repair") throw new Error(outcome.reason);
    expect(affected(outcome.after)).toBe(false);
  });

  it("selects only version 2 rows with an empty weeks list", () => {
    const { grades } = damaged();
    expect(affected(grades, [3])).toBe(false);
    expect(affected(grades, null)).toBe(false);
    expect(isAffected({ snapshot_version: 1, weeks: [], grades })).toBe(false);
    expect(affected(null)).toBe(false);
  });

  it("skips malformed stored inputs with a reason and does not throw", () => {
    const row = damaged();
    expect(repairSnapshotGrades({ ...row, board: null }, SETTINGS)).toEqual({
      status: "skip",
      reason: "stored inputs are missing or not the expected shape: board.players, board.pickValues",
    });
    const broken = repairSnapshotGrades(
      { ...row, board: { players: [null], pickValues: [] } },
      SETTINGS,
    );
    expect(broken.status).toBe("skip");
    if (broken.status === "skip") expect(broken.reason).toContain("could not be graded");
  });
});
