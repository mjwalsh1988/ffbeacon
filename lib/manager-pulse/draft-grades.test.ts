import { describe, expect, it } from "vitest";
import { adpScoreFromRoom, storedGradeFor, usualLogRatio, type RoomPick, type ScoredRoom } from "./draft-grades";
import rooms from "./draft-slot-rooms.fixture.json";

const storedRooms: Record<string, string[]> = rooms;

const SNAKE: ScoredRoom = {
  draftType: "snake",
  teams: 12,
  formatSlug: "redraft-ppr-std",
  rosterPositions: ["QB", "RB", "WR", "TE", "FLEX", "BN"],
  bestBall: false,
};

/** Who picks at this spot in a snake draft. */
const snakeTeam = (index: number, teams: number) => {
  const round = Math.floor(index / teams);
  const spot = index % teams;
  return (round % 2 === 0 ? spot : teams - 1 - spot) + 1;
};

/**
 * A 12-team room of four rounds in which every pick is at the usual ratio for
 * its slot. Team 1's players usually go `steal` times earlier than that.
 */
function room(teams: number, steal: number, playerPool = "everyone"): RoomPick[] {
  return Array.from({ length: teams * 4 }, (_, i) => {
    const rosterId = snakeTeam(i, teams);
    const pickNo = i + 1;
    const usualAdp = (((i * 12) / teams) + 1) / Math.exp(usualLogRatio((i * 12) / teams + 1, playerPool));
    return {
      rosterId,
      pickNo,
      isKeeper: false,
      playerPool,
      adp: rosterId === 1 ? usualAdp / steal : usualAdp,
    };
  });
}

describe("adpScoreFromRoom", () => {
  it("puts a team that waited for its players above 50 and one that reached below", () => {
    expect(adpScoreFromRoom(room(12, 2), SNAKE, 1)).toBeGreaterThan(70);
    expect(adpScoreFromRoom(room(12, 0.5), SNAKE, 1)).toBeLessThan(30);
  });

  /**
   * Every stored draft behind each row of offsets, read on 2026-12-26: one line
   * a draft, one figure a slot, being that team's average distance from the
   * usual ln(pick / ADP) in thousandths. Figures after a bar are teams with no
   * first round pick of their own. No names, ids or players.
   */
  const CASES = [
    { name: "one QB, 10 teams", teams: 10, over: {}, pool: "everyone" },
    { name: "one QB, 12 teams", teams: 12, over: {}, pool: "everyone" },
    { name: "one QB, 18 teams", teams: 18, over: {}, pool: "everyone" },
    { name: "superflex, 12 teams", teams: 12, over: { formatSlug: "redraft-ppr-sflex" }, pool: "everyone" },
    {
      name: "superflex rookies, 12 teams",
      teams: 12,
      over: { draftType: "linear", formatSlug: "dynasty-ppr-sflex" },
      pool: "rookies",
    },
  ] as const;

  it.each(CASES)("averages about 50 from every slot over the stored drafts ($name)", ({ name, teams, over, pool }) => {
    const draft: ScoredRoom = { ...SNAKE, ...over, teams };
    const scores: number[][] = Array.from({ length: teams }, () => []);
    for (const line of storedRooms[name]) {
      const [slots, extra] = line.split("|");
      // Three picks a team, its first at its slot, all as late as its average.
      const picks: RoomPick[] = [];
      let nextPick = teams;
      const add = (rosterId: number, first: number | null, late: number) => {
        const pickNos = [first ?? (nextPick += 1), (nextPick += 1), (nextPick += 1)];
        for (const pickNo of pickNos) {
          const at = ((pickNo - 1) * 12) / teams + 1;
          const adp = at / Math.exp(usualLogRatio(at, pool) + late / 1000);
          picks.push({ rosterId, pickNo, isKeeper: false, playerPool: pool, adp });
        }
      };
      const held = slots.split(",").flatMap((v, i) => (v === "" ? [] : [{ slot: i + 1, late: Number(v) }]));
      for (const { slot, late } of held) add(slot, slot, late);
      extra?.split(",").forEach((v, i) => add(100 + i, null, Number(v)));
      for (const { slot } of held) scores[slot - 1].push(adpScoreFromRoom(picks, draft, slot)!);
    }
    for (const slot of scores) {
      const average = slot.reduce((sum, v) => sum + v, 0) / slot.length;
      expect(average).toBeGreaterThan(47.5);
      expect(average).toBeLessThan(52.5);
    }
  });

  it("takes nothing off for the slot when a team had no first round pick of its own", () => {
    // Everyone level but for float noise, so any distance from 50 is the slot offset.
    const picks = room(12, 1);
    expect(adpScoreFromRoom(picks, SNAKE, 1)).toBe(54);
    const traded = picks.map((p) => (p.pickNo === 1 ? { ...p, rosterId: 2 } : p));
    expect(adpScoreFromRoom(traded, SNAKE, 1)).toBe(50);
  });

  it.each([
    ["a size nobody measured", { draftType: "snake", teams: 32 }, "everyone"],
    ["an unknown size", { draftType: "snake", teams: null }, "everyone"],
    ["a full draft that is not a snake", { draftType: "linear", teams: 12 }, "everyone"],
    ["a rookie draft that is not linear", { draftType: "snake", teams: 12 }, "rookies"],
    ["a rookie draft of a size nobody measured", { draftType: "linear", teams: 14 }, "rookies"],
  ])("has no score for %s", (_label, over, pool) => {
    const formatSlug = pool === "rookies" ? "dynasty-ppr-sflex" : SNAKE.formatSlug;
    const draft = { ...SNAKE, formatSlug, ...over };
    expect(adpScoreFromRoom(room(draft.teams ?? 12, 2, pool), draft, 1)).toBeNull();
  });

  it("corrects superflex and one-QB drafts of the same size by their own rows", () => {
    // A level room, so the score is the correction alone. The first pick costs
    // a superflex team far more.
    const picks = room(12, 1);
    expect(adpScoreFromRoom(picks, { ...SNAKE, formatSlug: "redraft-ppr-sflex" }, 1)).toBe(65);
    expect(adpScoreFromRoom(picks, SNAKE, 1)).toBe(54);
  });

  const SUPERFLEX = { formatSlug: "redraft-ppr-sflex" };
  it.each<[string, Partial<ScoredRoom>, string]>([
    ["superflex with 10 teams", { ...SUPERFLEX, teams: 10 }, "everyone"],
    ["superflex with 18 teams", { ...SUPERFLEX, teams: 18 }, "everyone"],
    ["one QB with 14 teams", { teams: 14 }, "everyone"],
    ["one QB rookies", { draftType: "linear", formatSlug: "dynasty-ppr-std" }, "rookies"],
    ["one QB with tight end premium", { formatSlug: "redraft-ppr-tep" }, "everyone"],
    ["a one QB dynasty startup", { formatSlug: "dynasty-ppr-std" }, "everyone"],
    ["a one QB best ball draft", { bestBall: true }, "everyone"],
    ["two QB slots", { ...SUPERFLEX, rosterPositions: ["QB", "QB", "RB"] }, "everyone"],
    ["defensive players", { rosterPositions: ["QB", "RB", "IDP_FLEX"] }, "everyone"],
    ["an unknown format", { formatSlug: null }, "everyone"],
    ["an unknown lineup", { rosterPositions: [] }, "everyone"],
  ])("has no score for %s, which was not measured well enough", (_label, over, pool) => {
    const draft = { ...SNAKE, ...over };
    expect(adpScoreFromRoom(room(draft.teams!, 2, pool), draft, 1)).toBeNull();
  });

  it("scores a superflex best ball draft, which follows the superflex row", () => {
    const draft = { ...SNAKE, ...SUPERFLEX, bestBall: true };
    expect(adpScoreFromRoom(room(12, 2), draft, 1)).toBeGreaterThan(70);
  });

  it("has no score for an auction, a tiny room, or a team that made no pick", () => {
    expect(adpScoreFromRoom(room(12, 2), { ...SNAKE, draftType: "auction" }, 1)).toBeNull();
    expect(adpScoreFromRoom(room(3, 2), { ...SNAKE, teams: 3 }, 1)).toBeNull();
    expect(adpScoreFromRoom(room(12, 2), SNAKE, 99)).toBeNull();
  });

  it("has no score when most of the team's picks have no usual spot to compare with", () => {
    const thin = room(12, 2).map((p) => (p.rosterId === 1 && p.pickNo > 24 ? { ...p, adp: null } : p));
    expect(adpScoreFromRoom(thin, SNAKE, 1)).toBeNull();
    expect(adpScoreFromRoom(thin, SNAKE, 2)).not.toBeNull();
  });

  it("ignores keepers", () => {
    const kept: RoomPick = { rosterId: 1, pickNo: 1, isKeeper: true, playerPool: "everyone", adp: 300 };
    expect(adpScoreFromRoom([...room(12, 1), kept], SNAKE, 1)).toBe(adpScoreFromRoom(room(12, 1), SNAKE, 1));
  });
});

describe("usualLogRatio", () => {
  it("runs smoothly between the measured points and holds the last one", () => {
    expect(usualLogRatio(1, "everyone")).toBe(-0.7);
    expect(usualLogRatio(3, "everyone")).toBeCloseTo(-0.417, 2);
    expect(usualLogRatio(5000, "everyone")).toBe(0.23);
    expect(usualLogRatio(2, "rookies")).toBe(-0.345);
  });
});

describe("storedGradeFor", () => {
  it("finds the team's score and never turns a missing one into zero", () => {
    const grades = [{ rosterId: 3, score: 61.4 }, { rosterId: 4, score: null }];
    expect(storedGradeFor(grades, 3)).toBe(61.4);
    expect(storedGradeFor(grades, 4)).toBeNull();
    expect(storedGradeFor(grades, 5)).toBeNull();
    expect(storedGradeFor(null, 3)).toBeNull();
  });
});
