import { describe, expect, it } from "vitest";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { buildTeamRoster, type TeamRoster } from "./roster";
import {
  LINEUP_SLOT_KEYS,
  playerEntryId,
  rookiePickEntryId,
  type PickRecord,
  type PlayerRoomPick,
  type RookieRoomPick,
} from "./types";

function record(pickNo: number, seq = pickNo): PickRecord {
  return {
    pickNo,
    round: 1,
    seat: 1,
    seq,
    pickedAt: "2026-12-30T12:00:00.000Z",
    madeBy: "member",
    changed: false,
  };
}

function player(pickNo: number, position: PlayerRoomPick["position"], overallRank = pickNo): PlayerRoomPick {
  const id = `${position}${pickNo}`;
  return {
    ...record(pickNo),
    kind: "player",
    entryId: playerEntryId(id),
    playerId: id,
    name: id,
    position,
    nflTeam: null,
    overallRank,
    value: null,
  };
}

function rookie(pickNo: number, seq = pickNo): RookieRoomPick {
  return { ...record(pickNo, seq), kind: "rookie_pick", entryId: rookiePickEntryId(2027), classYear: 2027 };
}

const oneQb = dynastyDefaultLineup({ isSuperflex: false });
const superflex = dynastyDefaultLineup({ isSuperflex: true });

function names(roster: TeamRoster, slot: string): (string | null)[] {
  return roster.starters.filter((s) => s.slot === slot).map((s) => s.player?.name ?? null);
}

/** Open spots counted from the placed players must match the engine's counts. */
function expectConsistent(roster: TeamRoster) {
  for (const key of LINEUP_SLOT_KEYS) {
    expect(names(roster, key).filter((n) => n === null).length).toBe(roster.open[key]);
  }
}

describe("buildTeamRoster", () => {
  it("shows every spot open for an empty team", () => {
    const roster = buildTeamRoster(superflex, []);
    expect(roster.openStarterCount).toBe(10);
    expect(roster.starters).toHaveLength(10);
    expectConsistent(roster);
  });

  it("fills flex with the extra backs and receivers", () => {
    const roster = buildTeamRoster(oneQb, [
      player(1, "RB"),
      player(2, "RB"),
      player(3, "RB"),
      player(4, "TE"),
      player(5, "TE"),
      player(6, "RB"),
    ]);
    expect(names(roster, "FLEX")).toEqual(["RB3", "TE5"]);
    expect(roster.bench.map((p) => p.name)).toEqual(["RB6"]);
    expectConsistent(roster);
  });

  it("starts the best ranked player at a position, whenever picked", () => {
    const roster = buildTeamRoster(oneQb, [player(1, "QB", 40), player(20, "QB", 5)]);
    expect(names(roster, "QB")).toEqual(["QB20"]);
    expect(roster.bench.map((p) => p.name)).toEqual(["QB1"]);
    expectConsistent(roster);
  });

  it("puts a second quarterback in superflex", () => {
    const roster = buildTeamRoster(superflex, [player(1, "QB"), player(2, "QB"), player(3, "QB")]);
    expect(names(roster, "SUPER_FLEX")).toEqual(["QB2"]);
    expect(roster.bench.map((p) => p.name)).toEqual(["QB3"]);
    expect(roster.open.SUPER_FLEX).toBe(0);
    expectConsistent(roster);
  });

  it("starts a quarterback in superflex ahead of a better ranked back", () => {
    const roster = buildTeamRoster(superflex, [
      player(1, "QB", 3),
      player(2, "RB", 5),
      player(3, "RB", 8),
      player(4, "RB", 12),
      player(5, "RB", 15),
      player(6, "RB", 20),
      player(7, "QB", 30),
    ]);
    expect(names(roster, "RB")).toEqual(["RB2", "RB3"]);
    expect(names(roster, "FLEX")).toEqual(["RB4", "RB5"]);
    expect(names(roster, "SUPER_FLEX")).toEqual(["QB7"]);
    expect(roster.bench.map((p) => p.name)).toEqual(["RB6"]);
    expectConsistent(roster);
  });

  it("puts a back in superflex when there is no spare quarterback", () => {
    const roster = buildTeamRoster({ ...superflex, FLEX: 0 }, [
      player(1, "QB"),
      player(2, "RB"),
      player(3, "RB"),
      player(4, "RB"),
    ]);
    expect(names(roster, "SUPER_FLEX")).toEqual(["RB4"]);
    expectConsistent(roster);
  });

  it("keeps a second quarterback on the bench in 1QB", () => {
    const roster = buildTeamRoster(oneQb, [player(1, "QB"), player(2, "QB")]);
    expect(roster.bench).toHaveLength(1);
    expectConsistent(roster);
  });

  it("groups rookie picks in the order taken, which fill no starting spot", () => {
    // Pick 3 was removed and filled again last, so it comes after pick 9.
    const roster = buildTeamRoster(superflex, [rookie(3, 31), rookie(9)]);
    expect(roster.rookiePicks.map((p) => p.pickNo)).toEqual([9, 3]);
    expect(roster.openStarterCount).toBe(10);
    expect(roster.bench).toHaveLength(0);
    expectConsistent(roster);
  });

  it("starts a kicker only when the lineup has the spot", () => {
    expect(buildTeamRoster(oneQb, [player(1, "K")]).bench).toHaveLength(1);
    const roster = buildTeamRoster({ ...oneQb, K: 1 }, [player(1, "K")]);
    expect(names(roster, "K")).toEqual(["K1"]);
    expectConsistent(roster);
  });

  it("counts open spots with and without kicker and defense", () => {
    const roster = buildTeamRoster({ ...oneQb, K: 1, DEF: 1 }, [player(1, "RB")]);
    // 9 spots plus K and DEF, less the back.
    expect(roster.openStarterCount).toBe(10);
    expect(roster.openStarterCountBeforeKickers).toBe(8);
  });
});
