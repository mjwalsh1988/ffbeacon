import { describe, expect, it } from "vitest";
import { takeoverCpuMode } from "./cpu-modes";
import { DEFAULT_CPU_WEIGHTS, mergeCpuWeights } from "./cpu-weights";
import { patienceOf, worryOf, type PatienceInput } from "./patience";
import { playerEntryId, type PlayerEntry, type RoomPick } from "./types";

type Position = "QB" | "RB" | "TE";

const profile = DEFAULT_CPU_WEIGHTS.modes[takeoverCpuMode("dynasty-startup").slug];

const player = (position: Position, nth: number, value: number, overallRank: number): PlayerEntry => ({
  kind: "player", entryId: playerEntryId(`${position}${nth}`), playerId: `${position}${nth}`, sleeperId: null,
  name: `${position} ${nth}`, sortName: "", position, nflTeam: null, ageDecimal: null, isRookie: false, value, overallRank,
  positionRank: nth, tier: 1, adp: null, production: null, stats: null, injury: null,
});

// One star at each position, and plenty of men worth about the same behind him.
const QBS = [player("QB", 1, 10000, 3), ...Array.from({ length: 23 }, (_, i) => player("QB", i + 2, 5000 - i, 30 + i))];
const TES = [player("TE", 1, 10000, 6), ...Array.from({ length: 11 }, (_, i) => player("TE", i + 2, 5000 - i, 60 + i))];
const BACKS = Array.from({ length: 40 }, (_, i) => player("RB", i + 1, 6000 - i, 100 + i));
const POOL = [...QBS, ...TES, ...BACKS];
const [starQb, usualQb] = QBS;
const [starTe, usualTe] = TES;

/** These players taken with the last picks before pick 25, one for each seat from the twelfth down. */
const lastPicks = (taken: readonly PlayerEntry[]): RoomPick[] =>
  taken.map((entry, i) => ({
    kind: "player", entryId: entry.entryId, position: entry.position, value: entry.value, pickNo: 24 - i, seat: 12 - i, round: 2,
  })) as unknown as RoomPick[];

function share(entry: PlayerEntry, change: Partial<PatienceInput> = {}): number {
  const picks = change.picks ?? [];
  return patienceOf({
    roomId: "room", seat: 1, pickNo: 25, playerPickNo: 25, settings: { teams: 12, rounds: 20 }, pool: POOL,
    board: POOL.filter((one) => !picks.some((pick) => pick.entryId === one.entryId)), picks,
    need: { QB: 2, RB: 2, WR: 3, TE: 1 }, have: { QB: 0, RB: 0, WR: 0, TE: 0 },
    profile, isTePremium: false, wideOpen: 1, weights: DEFAULT_CPU_WEIGHTS, ...change,
  })(entry);
}

describe("waiting on a quarterback or tight end", () => {
  it("holds back an ordinary one while plenty like him are left, and never a star", () => {
    expect(share(usualQb)).toBeLessThan(0.9);
    expect(share(usualTe)).toBeLessThan(0.9);
    expect(share(starQb)).toBe(1);
    expect(share(starTe)).toBe(1);
  });

  it("leaves other positions alone", () => {
    expect(share(BACKS[0])).toBe(1);
  });

  it("waits on a spare as well, a star included", () => {
    const have = { QB: 0, RB: 0, WR: 0, TE: 1 };
    expect(share(usualTe, { have })).toBeLessThan(0.9);
    expect(share(starTe, { have })).toBeLessThan(1);
  });

  it("waits less in a run, but not because stars went", () => {
    const calm = share(usualQb, { picks: lastPicks(BACKS.slice(0, 6)) });
    expect(share(usualQb, { picks: lastPicks([BACKS[0], ...QBS.slice(4, 10)]) })).toBeGreaterThan(calm);
    // His share with one star gone is the share with one back gone.
    expect(share(usualQb, { picks: lastPicks([starQb]) })).toBeCloseTo(share(usualQb, { picks: lastPicks([BACKS[0]]) }), 5);
  });

  it("lets a run go by once it is long, and looks elsewhere", () => {
    // The same six gone in both. In the second a back went last, so the run is over.
    const gone = QBS.slice(4, 10);
    const on = lastPicks(gone);
    const over = lastPicks([BACKS[0], ...gone]);
    for (let seat = 1; seat <= 12; seat += 1) {
      expect(share(usualQb, { seat, picks: on })).toBeLessThan(share(usualQb, { seat, picks: over }));
    }
    // Two in a row are no reason to stop, and no run turns a team off a star.
    const never = { ...DEFAULT_CPU_WEIGHTS, runTurnsAt: 32 };
    const two = lastPicks(gone.slice(0, 2));
    expect(share(usualQb, { picks: two })).toBe(share(usualQb, { picks: two, weights: never }));
    expect(share(starQb, { picks: on })).toBe(1);
  });

  it("never takes all of his worth off, however patient the team", () => {
    const weights = { ...DEFAULT_CPU_WEIGHTS, roomPatienceSpread: 1 };
    for (let seat = 1; seat <= 32; seat += 1) {
      for (const roomId of ["room", "other", "third"]) {
        expect(share(usualQb, { roomId, seat, weights, profile: { ...profile, patience: 1 } })).toBeGreaterThanOrEqual(0.1 - 1e-9);
      }
    }
  });

  it("counts the picks to its next turn in the order of the room", () => {
    // Seat 1 at pick 25 waits for pick 48 in a snake draft and for pick 37 in a linear one.
    const board = QBS.slice(0, 7);
    const picks = lastPicks(QBS.slice(7, 13));
    const wait = (draftOrder: "snake" | "linear") => share(usualQb, { board, picks, settings: { teams: 12, rounds: 20, draftOrder } });
    expect(wait("snake")).toBeGreaterThan(wait("linear"));
  });

  it("differs from room to room as a whole", () => {
    const ofRoom = (roomId: string, roomPatienceSpread: number) => {
      const weights = { ...DEFAULT_CPU_WEIGHTS, roomPatienceSpread };
      return worryOf(roomId, 1, "QB", profile, weights) / worryOf(roomId, 1, "QB", profile, { roomPatienceSpread: 0 });
    };
    const rooms = Array.from({ length: 20 }, (_, i) => `room-${i}`);
    expect(new Set(rooms.map((id) => ofRoom(id, 0))).size).toBe(1);
    expect(rooms.some((id) => ofRoom(id, 0.3) > 1)).toBe(true);
    expect(rooms.some((id) => ofRoom(id, 0.3) < 1)).toBe(true);
  });

  it("waits less when few good ones should be left at its next pick", () => {
    expect(share(usualQb, { board: QBS.slice(0, 3) })).toBeGreaterThan(share(usualQb));
  });

  it("stops waiting once he has fallen far enough past his price", () => {
    const fallen = (playerPickNo: number) => share(usualQb, { playerPickNo });
    expect(fallen(45)).toBeGreaterThan(fallen(25));
    expect(fallen(30 + 12 * DEFAULT_CPU_WEIGHTS.waitRounds * 2)).toBe(1);
  });

  it("stops waiting when the back and receiver spots are full", () => {
    expect(share(usualQb, { wideOpen: 0.25 })).toBeGreaterThan(share(usualQb));
    expect(share(usualQb, { wideOpen: 0 })).toBe(1);
  });

  it("is not the same for every team, and always the same for one", () => {
    const shares = Array.from({ length: 12 }, (_, i) => share(usualQb, { seat: i + 1 }));
    expect(new Set(shares).size).toBeGreaterThan(8);
    expect(share(usualQb, { seat: 4 })).toBe(shares[3]);
  });

  it("is off in a mode with no patience", () => {
    const off = { ...profile, patience: 0 };
    expect(share(usualQb, { profile: off })).toBe(1);
    expect(worryOf("room", 1, "QB", off, DEFAULT_CPU_WEIGHTS)).toBe(1);
    expect(worryOf("room", 1, "QB", profile, DEFAULT_CPU_WEIGHTS)).toBeLessThan(1);
  });
});

describe("a star tight end in tight end premium", () => {
  it("is marked down a little, and nobody else is", () => {
    expect(share(starTe, { isTePremium: true })).toBeCloseTo(DEFAULT_CPU_WEIGHTS.tePremiumStarShare, 5);
    expect(share(usualTe, { isTePremium: true })).toBe(share(usualTe));
    expect(share(starQb, { isTePremium: true })).toBe(1);
  });
});

describe("an admin override saved before these existed", () => {
  it("gets the standard numbers", () => {
    const stored = JSON.parse(JSON.stringify(DEFAULT_CPU_WEIGHTS)) as Record<string, unknown> & {
      modes: Record<string, Record<string, unknown>>;
    };
    for (const key of ["tePremiumStarShare", "starLead", "waitLeft", "waitRounds", "waitRoundsOneSpot"]) delete stored[key];
    for (const mode of Object.values(stored.modes)) {
      delete mode.patience;
      delete mode.runTrigger;
    }
    expect(mergeCpuWeights(DEFAULT_CPU_WEIGHTS, { ...stored, superflexQbNudge: 1.25 })).toEqual({
      ...DEFAULT_CPU_WEIGHTS,
      superflexQbNudge: 1.25,
    });
  });
});
