/**
 * What makes a computer team draft like a person (plan 21.4): injuries, a roster that
 * makes sense, a mode you can see, and taking a player who falls. Fixed rooms on the
 * made up pool, so the same code always gives the same numbers. The same things on the
 * live players are in scripts/mock-draft-cpu-sim.ts.
 */

import { describe, expect, it, vi } from "vitest";
import { slotFitFor } from "@/lib/on-the-clock/recommend";
import { availabilityShare, injuryClass, isOutNow } from "./availability";
import { chooseCpuPick } from "./cpu";
import { CPU_MODES, RANDOM_CPU_PLAN } from "./cpu-modes";
import { resolveRoomCpu } from "./cpu-plans";
import { DEFAULT_CPU_WEIGHTS } from "./cpu-weights";
import { fallFactor, ownMindFactor } from "./cpu-worth";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { buildTeamRoster } from "./roster";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "./test-fixtures";
import type { InjuryInfo, PlayerEntry, PoolEntry, RoomPick } from "./types";

const [COMPETITOR, BALANCED, REBUILDER] = CPU_MODES;
/** The three modes these tests are about. A mode added later has its own tests. */
const KNOWN = [COMPETITOR, BALANCED, REBUILDER];
// Whole drafts take a few seconds each on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

const MODES = KNOWN.map((mode) => mode.slug);
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

const onePlayer = buildSyntheticPool()[20] as PlayerEntry;
const listed = (more: Partial<InjuryInfo>): PlayerEntry => ({
  ...onePlayer,
  injury: {
    status: null, bodyPart: null, startedOn: null, level: null,
    missedBySeason: null, seasonsMissed: 0, limitedHistory: false, ...more,
  },
});
const ACL = listed({ status: "IR", bodyPart: "Knee - ACL" });
const ANKLE = listed({ status: "Out", bodyPart: "Ankle" });
const UNKNOWN: PlayerEntry = { ...onePlayer, injuryUnknown: true };

interface RoomOptions {
  pool?: PoolEntry[];
  nflTeams?: boolean;
  superflex?: boolean;
  tePremium?: boolean;
  rounds?: number;
  rookieRounds?: number;
  modeFor: (seat: number) => string;
}
function room(id: string, options: RoomOptions) {
  const { superflex = false, tePremium = false, rounds = 20, rookieRounds = 0, nflTeams = false, modeFor } = options;
  const pool = options.pool ?? buildSyntheticPool({ superflex, rookieRounds, injuries: true, nflTeams });
  const picks = simulateDraft({
    roomId: id, pool, rounds,
    format: syntheticFormat(superflex, tePremium),
    lineup: dynastyDefaultLineup({ isSuperflex: superflex }),
    planForSeat: modeFor,
  });
  return { pool, picks, byId: new Map(pool.map((entry) => [entry.entryId, entry])) };
}

describe("injuries", () => {
  it("sorts a listing into long, out, unknown or none", () => {
    expect([ACL, ANKLE, UNKNOWN, onePlayer].map(injuryClass)).toEqual(["severe", "out", "unknown", null]);
    expect(injuryClass(listed({ status: "Questionable" }))).toBe("minor");
    expect(isOutNow(UNKNOWN)).toBe(false);
  });

  it("marks a hurt player down most for a competitor and least for a rebuilder", () => {
    const share = (entry: PoolEntry) => KNOWN.map((mode) => availabilityShare(entry, mode.profile));
    const [competitor, balanced, rebuilder] = share(ACL);
    expect(competitor).toBeLessThan(balanced);
    expect(balanced).toBeLessThan(rebuilder);
    for (const { profile } of KNOWN) {
      const { severe, out, highRisk, repeat, unknown } = profile.availability;
      expect(severe).toBeLessThan(out);
      expect(highRisk).toBeLessThan(repeat);
      expect(repeat).toBeLessThan(1);
      // Not knowing is never the same as healthy.
      expect(unknown).toBeLessThan(1);
      expect(availabilityShare(onePlayer, profile)).toBe(1);
      expect(availabilityShare(listed({ status: "Out", bodyPart: "Ankle", level: 2 }), profile)).toBe(out);
    }
  });

  it("lets a star with a short injury go near his rank once the season is late", () => {
    const pool = buildSyntheticPool({ injuries: true }).map((entry) =>
      entry.kind === "player" && entry.injury?.bodyPart === "Ankle"
        ? { ...entry, injury: { ...entry.injury, shortTerm: true as const } }
        : entry,
    );
    const at = new Map<number, number[]>();
    for (let draft = 0; draft < 8; draft += 1) {
      const { picks } = room(`short-${draft}`, { pool, superflex: true, modeFor: () => COMPETITOR.slug });
      for (const pick of picks) {
        const entry = pool.find((other) => other.entryId === pick.entryId)!;
        if (entry.kind !== "player" || entry.overallRank > 50 || !entry.injury?.shortTerm) continue;
        at.set(entry.overallRank, [...(at.get(entry.overallRank) ?? []), pick.pickNo]);
      }
    }
    expect(at.size).toBeGreaterThan(0);
    for (const [rank, taken] of at) expect(mean(taken) - rank).toBeLessThanOrEqual(15);
  });

  /** How far hurt and healthy top 100 players fall past their rank, for each mode in a room of its own. */
  const fallsOn = (pool: PoolEntry[]) =>
    MODES.map((mode) => {
      const hurt: number[] = [];
      const healthy: number[] = [];
      for (let draft = 0; draft < 4; draft += 1) {
        const { picks } = room(`hurt-${draft}`, { pool, modeFor: () => mode });
        const pickOf = new Map(picks.map((pick) => [pick.entryId, pick.pickNo]));
        for (const entry of pool) {
          if (entry.kind !== "player" || entry.overallRank > 100) continue;
          const fall = (pickOf.get(entry.entryId) ?? 241) - entry.overallRank;
          if (injuryClass(entry) === "severe") hurt.push(fall);
          else if (!entry.injury) healthy.push(fall);
        }
      }
      expect(hurt.length).toBeGreaterThan(4);
      return { hurt: mean(hurt), healthy: mean(healthy) };
    });

  it("lets a hurt star fall well past a healthy one in every mode, furthest among competitors", () => {
    const falls = fallsOn(buildSyntheticPool({ superflex: false, injuries: true }));
    for (const { hurt, healthy } of falls) expect(hurt).toBeGreaterThan(healthy + 10);
    expect(falls[0].hurt).toBeGreaterThan(falls[1].hurt + 10);
    expect(falls[0].hurt).toBeGreaterThan(falls[2].hurt + 10);
  });

  it("lets a young hurt star fall least among rebuilders", () => {
    const falls = fallsOn(
      buildSyntheticPool({ superflex: false, injuries: true }).map((entry) =>
        entry.kind === "player" && injuryClass(entry) === "severe" ? { ...entry, ageDecimal: 23 } : entry,
      ),
    );
    expect(falls[0].hurt).toBeGreaterThan(falls[1].hurt + 10);
    expect(falls[1].hurt).toBeGreaterThan(falls[2].hurt);
  });

  it.each([20, 25, 30])("stops every mode from collecting hurt players over %i rounds", (rounds) => {
    // Written out, not read from the profiles. One more for each 5 rounds past 20.
    const inAll = [1, 2, 2].map((most) => most + (rounds - 20) / 5);
    for (let draft = 0; draft < 4; draft += 1) {
      const modeFor = (seat: number) => MODES[(seat + draft) % 3];
      const { picks, byId } = room(`limit-${draft}`, { rounds, modeFor });
      for (let seat = 1; seat <= 12; seat += 1) {
        const out = picks.filter((pick) => pick.seat === seat && isOutNow(byId.get(pick.entryId)!));
        expect(out.filter((pick) => pick.round <= 10).length).toBeLessThanOrEqual(1);
        expect(out.length).toBeLessThanOrEqual(inAll[(seat + draft) % 3]);
      }
    }
  });
});

describe("the roster a team ends with", () => {
  it.each([
    { superflex: false, tePremium: false, rounds: 20, rookieRounds: 4 },
    { superflex: false, tePremium: false, rounds: 25, rookieRounds: 0 },
    { superflex: false, tePremium: true, rounds: 25, rookieRounds: 4 },
    { superflex: true, tePremium: false, rounds: 20, rookieRounds: 4 },
    { superflex: true, tePremium: true, rounds: 25, rookieRounds: 0 },
  ])("makes sense: superflex $superflex, tight end premium $tePremium, $rounds rounds, $rookieRounds rookie rounds", (setup) => {
    for (let draft = 0; draft < 3; draft += 1) {
      const { picks } = room(`shape-${draft}`, { ...setup, modeFor: (seat) => MODES[(seat + draft) % 3] });
      for (let seat = 1; seat <= 12; seat += 1) {
        const count = (position: string) =>
          picks.filter((pick) => pick.seat === seat && pick.kind === "player" && pick.position === position).length;
        expect(count("QB")).toBeLessThanOrEqual(setup.superflex ? 4 : 2);
        expect(count("QB")).toBeGreaterThanOrEqual(setup.superflex ? 2 : 1);
        expect(count("TE")).toBeGreaterThanOrEqual(1);
        expect(count("TE")).toBeLessThanOrEqual(3);
        expect(count("RB")).toBeGreaterThanOrEqual(4);
        expect(count("WR")).toBeGreaterThanOrEqual(4);
      }
    }
  });
});

describe("the bench", () => {
  const countOf = (picks: readonly RoomPick[], seat: number, position: string) =>
    picks.filter((pick) => pick.seat === seat && pick.kind === "player" && pick.position === position).length;

  it("follows the lineup for a balanced team: 8 or 9 backs and 11 or 12 receivers in 25 rounds", () => {
    for (let draft = 0; draft < 3; draft += 1) {
      const { picks } = room(`bench-${draft}`, { rounds: 25, modeFor: () => BALANCED.slug });
      for (let seat = 1; seat <= 12; seat += 1) {
        expect([8, 9]).toContain(countOf(picks, seat, "RB"));
        expect([11, 12]).toContain(countOf(picks, seat, "WR"));
      }
    }
  });

  it("leaves a rebuilder at least 9 healthy backs and receivers beside its rookie picks", () => {
    for (let draft = 0; draft < 4; draft += 1) {
      const { picks, byId } = room(`wide-${draft}`, { superflex: true, rookieRounds: 4, modeFor: () => REBUILDER.slug });
      for (let seat = 1; seat <= 12; seat += 1) {
        const healthy = picks.filter((pick) => pick.seat === seat && !isOutNow(byId.get(pick.entryId)!));
        expect(countOf(healthy, seat, "RB") + countOf(healthy, seat, "WR")).toBeGreaterThanOrEqual(9);
      }
    }
  });

  it("almost never holds three at one position from one NFL team", () => {
    let teams = 0;
    let stacked = 0;
    for (let draft = 0; draft < 24; draft += 1) {
      const { picks } = room(`stack-${draft}`, {
        superflex: draft % 2 === 0, nflTeams: true, modeFor: (seat) => MODES[(seat + draft) % 3],
      });
      for (let seat = 1; seat <= 12; seat += 1) {
        const counts = new Map<string, number>();
        for (const pick of picks) {
          if (pick.seat !== seat || pick.kind !== "player") continue;
          const key = `${pick.position}:${pick.nflTeam}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        teams += 1;
        if (Math.max(...counts.values()) >= 3) stacked += 1;
      }
    }
    expect(stacked / teams).toBeLessThan(0.02);
  });
});

describe("what a mode does to a team", () => {
  /** Four teams on each mode, over six rooms. */
  const totals = MODES.map(() => ({ age: [] as number[], points: [] as number[], rookies: [] as number[] }));
  for (let draft = 0; draft < 6; draft += 1) {
    const modeOf = (seat: number) => (seat + draft) % 3;
    const { picks, byId } = room(`mode-${draft}`, { superflex: true, rookieRounds: 4, modeFor: (seat) => MODES[modeOf(seat)] });
    for (let seat = 1; seat <= 12; seat += 1) {
      const mine = picks.filter((pick) => pick.seat === seat);
      const early = mine.slice(0, 12).flatMap((pick) => {
        const entry = byId.get(pick.entryId);
        return entry?.kind === "player" ? [entry] : [];
      });
      const total = totals[modeOf(seat)];
      total.age.push(mean(early.flatMap((entry) => entry.ageDecimal ?? [])));
      total.points.push(mean(early.flatMap((entry) => entry.production?.pointsAboveReplacement ?? [])));
      total.rookies.push(mine.filter((pick) => pick.kind === "rookie_pick").length);
    }
  }
  const [competitor, balanced, rebuilder] = totals.map(({ age, points, rookies }) => ({
    age: mean(age), points: mean(points), rookies: mean(rookies),
  }));

  it("ages the teams from rebuilder to balanced to competitor, well apart", () => {
    expect(balanced.age).toBeGreaterThan(rebuilder.age + 0.6);
    expect(competitor.age).toBeGreaterThan(balanced.age + 0.6);
  });

  it("gives the competitor the most points now", () => {
    expect(competitor.points).toBeGreaterThan(balanced.points + 5);
    expect(balanced.points).toBeGreaterThan(rebuilder.points);
  });

  it("gives the rebuilder the most rookie picks and the competitor the fewest", () => {
    expect(rebuilder.rookies).toBeGreaterThan(balanced.rookies);
    expect(balanced.rookies).toBeGreaterThan(competitor.rookies);
  });
});

describe("the last draw", () => {
  // Written out, not read from the profiles.
  it.each([
    [COMPETITOR, 0.6],
    [BALANCED, 0.8],
    [REBUILDER, 0.75],
  ] as const)("never reaches for a player worth far less than the best one that fills a spot: %#", (mode, least) => {
    const lineup = dynastyDefaultLineup({ isSuperflex: true });
    const shares: number[] = [];
    for (let draft = 0; draft < 6; draft += 1) {
      const id = `draw-${draft}`;
      const { pool, picks } = room(id, { superflex: true, modeFor: () => mode.slug });
      for (let pickNo = 1; pickNo <= picks.length; pickNo += 1) {
        const { entry, explanation } = chooseCpuPick({
          roomId: id, pickNo, seat: picks[pickNo - 1].seat, pool, picks: picks.slice(0, pickNo - 1), plan: mode.slug,
          weights: DEFAULT_CPU_WEIGHTS, settings: { teams: 12, rounds: 20, lineup }, format: syntheticFormat(true),
        })!;
        if (explanation.reason !== "draw" || explanation.mustFillStarter) continue;
        const { candidates, openStarters } = explanation;
        // A second tight end waits for the full lineup, so he does not set the bar.
        const hasTightEnd = picks.slice(0, pickNo - 1).some(
          (pick) => pick.seat === picks[pickNo - 1].seat && pick.kind === "player" && pick.position === "TE",
        );
        const isSecond = (one: PoolEntry) => hasTightEnd && one.kind === "player" && one.position === "TE";
        const starters = openStarters > 0 ? candidates.filter((one) => one.slot !== null && !isSecond(one.entry)) : [];
        const options = starters.length > 0 ? starters : candidates;
        const best = Math.max(...options.map((one) => one.value));
        const taken = candidates.find((one) => one.entry === entry)!.value / best;
        // When all of those are a long way off, one worth a little less may do.
        const allFar = options.every(
          (one) => one.value < best * least - 1e-6 || (one.entry.kind === "player" && one.entry.overallRank - pickNo > 18),
        );
        if (allFar) expect(taken).toBeGreaterThanOrEqual(least * 0.7 - 1e-6);
        else shares.push(taken);
      }
    }
    expect(shares.length).toBeGreaterThan(500);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(least - 1e-6);
  });
});

describe("a player still a long way off", () => {
  /** Rounds 1 to 14: picks more than 18 ahead of his rank and ADP that the lineup did not force. */
  const reachesIn = (id: string, superflex: boolean, modeFor: (seat: number) => string) => {
    let reaches = 0;
    simulateDraft({
      roomId: id, pool: buildSyntheticPool({ superflex }), rounds: 20, format: syntheticFormat(superflex),
      lineup: dynastyDefaultLineup({ isSuperflex: superflex }), planForSeat: modeFor, until: 168,
      onPick: ({ entry, explanation }, pickNo) => {
        if (entry.kind !== "player" || explanation.mustFillStarter) return;
        const isFar = (one: PoolEntry) =>
          one.kind === "player" && Math.min(one.overallRank, one.adp ?? Infinity) - pickNo > 18;
        // Late on, a team with all the receivers it may have needs backs, and the made up pool
        // can have none left nearer than that. A spare tight end is no answer.
        const nearer = explanation.candidates.some(
          (one) => one.entry.kind === "player" && /RB|WR/.test(one.entry.position) && !isFar(one.entry),
        );
        if (isFar(entry) && nearer) reaches += 1;
      },
    });
    return reaches;
  };

  it.each([false, true])("is never taken in a mixed room: superflex %s", (superflex) => {
    for (let draft = 0; draft < 24; draft += 1) {
      expect(reachesIn(`reach-${draft}`, superflex, (seat) => MODES[(seat + draft) % 3])).toBe(0);
    }
  });

  it.each(MODES.flatMap((mode) => [[mode, false], [mode, true]] as const))(
    "is never taken when every team is on %s: superflex %s",
    (mode, superflex) => {
      for (let draft = 0; draft < 8; draft += 1) expect(reachesIn(`reach-${mode}-${draft}`, superflex, () => mode)).toBe(0);
    },
  );
});

describe("the top of a draft", () => {
  it.each([null, ...MODES].flatMap((mode) => [[mode, false], [mode, true]] as const))(
    "never lets a healthy top 3 player past pick 8, every team on %s (null is mixed): superflex %s",
    (mode, superflex) => {
      const lineup = dynastyDefaultLineup({ isSuperflex: superflex });
      for (let draft = 0; draft < 24; draft += 1) {
        const picks = simulateDraft({
          roomId: `top-${draft}`, pool: buildSyntheticPool({ superflex }), format: syntheticFormat(superflex), lineup,
          planForSeat: (seat) => mode ?? MODES[(seat + draft) % 3], until: 8,
        });
        const ranks = picks.map((pick) => (pick.kind === "player" ? pick.overallRank : 0));
        // And nobody goes more than three quarters of a round early. The made up pool has no ADP.
        ranks.forEach((rank, i) => expect(rank - (i + 1)).toBeLessThanOrEqual(9));
        expect(ranks).toEqual(expect.arrayContaining([1, 2, 3]));
      }
    },
  );

  it("lets him fall when he is hurt, high risk or not known, or when the market has him later", () => {
    const pool = buildSyntheticPool({ superflex: false });
    const first = pool[0] as PlayerEntry;
    const at10 = (change: Partial<PlayerEntry>) =>
      chooseCpuPick({
        roomId: "due", pickNo: 10, seat: 3, picks: [], plan: COMPETITOR.slug, weights: DEFAULT_CPU_WEIGHTS,
        pool: [{ ...first, ...change }, ...pool.slice(1)], format: syntheticFormat(false),
        settings: { teams: 12, rounds: 20, lineup: dynastyDefaultLineup({ isSuperflex: false }) },
      })!;
    expect(at10({})).toMatchObject({ entry: { overallRank: 1 }, explanation: { reason: "fall" } });
    const highRisk = { ...listed({ status: null }).injury!, level: 3 as const };
    for (const change of [{ injury: ACL.injury }, { injury: highRisk }, { injuryUnknown: true as const }, { adp: 40 }]) {
      // The next one due goes in his place.
      expect(at10(change).entry).not.toMatchObject({ overallRank: 1 });
    }
  });

  it("takes anyone three rounds past his rank and his ADP once the lineup is full", () => {
    const pool = buildSyntheticPool({ superflex: false });
    for (const mode of MODES) {
      const { picks } = room(`long-${mode}`, { pool, modeFor: () => mode });
      const open = new Set(picks.slice(0, 180).map((pick) => pick.entryId));
      for (const entry of pool) {
        if (entry.kind !== "player" || entry.overallRank > 120 || entry.position === "QB" || entry.position === "TE") continue;
        expect(open.has(entry.entryId)).toBe(true);
      }
    }
  });
});

describe("a player who falls", () => {
  const priced = (adp: number | null): PlayerEntry => ({ ...onePlayer, overallRank: 20, adp });

  it("is worth more the further he falls past both his rank and his ADP", () => {
    expect(fallFactor(priced(null), 24, 0.2)).toBe(1);
    expect(fallFactor(priced(null), 30, 0.2)).toBeCloseTo(1.1);
    expect(fallFactor(priced(null), 200, 0.2)).toBeCloseTo(1.2);
    // The market takes him at 40, so he has not fallen at 40.
    expect(fallFactor(priced(40), 40, 0.2)).toBe(1);
  });

  it("is no bargain when he is out, or when nobody knows", () => {
    for (const entry of [ACL, ANKLE, UNKNOWN]) expect(fallFactor(entry, 200, 0.2)).toBe(1);
  });

  it("tempts a competitor only when he scores now, and the other modes always", () => {
    expect(COMPETITOR.profile.fallNeedsProduction).toBeGreaterThanOrEqual(0.7);
    for (const { profile } of [BALANCED, REBUILDER]) expect(profile.fallNeedsProduction).toBe(0);
    for (const { profile } of KNOWN) expect(profile.fallBonus).toBeGreaterThan(0);
  });

  it("is taken by a competitor with a starting spot for him when he scores a lot now, and left when he scores little", () => {
    const pool = buildSyntheticPool({ superflex: false });
    const lineup = dynastyDefaultLineup({ isSuperflex: false });
    const rate = (points: number) => {
      let turns = 0;
      let taken = 0;
      for (let i = 0; i < 12; i += 1) {
        const rank = 14 + i * 5;
        const faller = { ...(pool[rank - 1] as PlayerEntry), production: { season: 2026, pointsAboveReplacement: points } };
        const without = pool.filter((entry) => entry.entryId !== faller.entryId);
        const { picks } = room(`scorer-${i}`, { pool: without, modeFor: () => COMPETITOR.slug });
        const board = pool.map((entry) => (entry.entryId === faller.entryId ? faller : entry));
        for (let seat = 1; seat <= 12; seat += 1) {
          const choice = chooseCpuPick({
            roomId: `scorer-${i}`, pickNo: rank + 12, seat, pool: board, picks: picks.slice(0, rank + 11),
            plan: COMPETITOR.slug, weights: DEFAULT_CPU_WEIGHTS, settings: { teams: 12, rounds: 20, lineup },
            format: syntheticFormat(false),
          })!;
          const mine = picks.slice(0, rank + 11).filter((pick) => pick.seat === seat);
          if (slotFitFor(faller.position, buildTeamRoster(lineup, mine).open).slot === null) continue;
          turns += 1;
          if (choice.entry.entryId === faller.entryId) taken += 1;
        }
      }
      expect(turns).toBeGreaterThan(80);
      return taken / turns;
    };
    expect(rate(220)).toBeGreaterThanOrEqual(0.7);
    expect(rate(-60)).toBeLessThanOrEqual(0.2);
  });

  it("is taken by a balanced team far more often than by a competitor who gains little now", () => {
    const pool = buildSyntheticPool({ superflex: false });
    const taken = [COMPETITOR, BALANCED].map(({ slug }) => {
      let count = 0;
      for (let i = 0; i < 40; i += 1) {
        const pickNo = 61 + i;
        const gone = pool.slice(0, pickNo - 1).filter((entry) => entry.kind === "player" && entry.overallRank !== pickNo - 20);
        const picks: RoomPick[] = gone.map((entry, n) => ({
          kind: "player", entryId: entry.entryId, pickNo: n + 1, seat: 2, position: "WR",
        }) as RoomPick);
        const fallen = pool[pickNo - 21] as PlayerEntry;
        // He scores little this season.
        const board = pool.map((entry) =>
          entry === fallen ? { ...fallen, production: { season: 2026, pointsAboveReplacement: -150 } } : entry,
        );
        const choice = chooseCpuPick({
          roomId: `fall-${i}`, pickNo, seat: 1, pool: board, picks, plan: slug, weights: DEFAULT_CPU_WEIGHTS,
          settings: { teams: 12, rounds: 20, lineup: dynastyDefaultLineup({ isSuperflex: false }) },
          format: syntheticFormat(false),
        });
        if (choice?.entry.entryId === fallen.entryId) count += 1;
      }
      return count / 40;
    });
    expect(taken[1]).toBeGreaterThanOrEqual(0.8);
    expect(taken[0]).toBeLessThan(taken[1] - 0.3);
  });
});

describe("a team's own mind", () => {
  const roomId = "own-mind";
  const teams = Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, plan: RANDOM_CPU_PLAN }));
  const { plans, weights } = resolveRoomCpu({ roomId, override: null, teams });
  const pool = buildSyntheticPool({ superflex: false });
  const options = {
    roomId, pool, weights,
    format: syntheticFormat(false),
    lineup: dynastyDefaultLineup({ isSuperflex: false }),
    planForSeat: (seat: number) => plans.get(seat)!,
  };
  const picks = simulateDraft(options);
  const pickFor = (pickNo: number, seat: number, made: readonly RoomPick[]) =>
    chooseCpuPick({
      ...options, pickNo, seat, picks: made, plan: plans.get(seat),
      settings: { teams: 12, rounds: 20, lineup: options.lineup },
    })!.entry.entryId;

  it.each(KNOWN.map((mode) => [mode.label, mode.profile] as const))(
    "of a %s stays the same all draft, differs by team and stays within a quarter",
    (_, profile) => {
      const factors = Array.from({ length: 12 }, (_, i) => ownMindFactor(roomId, i + 1, onePlayer, profile));
      expect(ownMindFactor(roomId, 3, onePlayer, profile)).toBe(factors[2]);
      expect(new Set(factors).size).toBeGreaterThan(8);
      expect(profile.taste).toBeLessThanOrEqual(0.24);
      expect(profile.positionLean).toBeLessThanOrEqual(0.14);
      const all = pool.flatMap((entry) => teams.map(({ seat }) => ownMindFactor(roomId, seat, entry, profile)));
      expect(Math.min(...all)).toBeGreaterThanOrEqual(0.75);
      expect(Math.max(...all)).toBeLessThanOrEqual(1.25);
    },
  );

  it("sends 12 teams after more than 6 players, and nobody reaches far in round 1", () => {
    const different: number[] = [];
    const shared: number[] = [];
    for (let draft = 0; draft < 24; draft += 1) {
      const id = `minds-${draft}`;
      const dealt = resolveRoomCpu({ roomId: id, override: null, teams, modes: KNOWN });
      const mode = (seat: number) => dealt.plans.get(seat)!;
      const made = simulateDraft({ ...options, roomId: id, planForSeat: mode });
      for (const pick of made.slice(0, 12)) if (pick.kind === "player") expect(pick.overallRank).toBeLessThanOrEqual(30);
      for (const round of [1, 3, 5, 7, 9, 11]) {
        const picks = made.slice(0, round * 12);
        const choices = teams.map(({ seat }) =>
          chooseCpuPick({
            ...options, roomId: id, pickNo: round * 12 + 1, seat, picks, plan: mode(seat),
            settings: { teams: 12, rounds: 20, lineup: options.lineup },
          })!,
        );
        // A star who has waited too long goes next whoever is on the clock. That is not taste.
        if (choices.every(({ explanation }) => explanation.reason !== "fall")) {
          different.push(new Set(choices.map(({ entry }) => entry.entryId)).size);
        }
        const tops = choices.map(({ explanation }) => explanation.candidates.slice(0, 3).map(({ entry }) => entry.entryId));
        tops.forEach((one, a) => {
          for (const other of tops.slice(a + 1)) shared.push(one.filter((entryId) => other.includes(entryId)).length / 3);
        });
      }
    }
    expect(different.length).toBeGreaterThan(100);
    // 6.3 before teams waited on quarterbacks and tight ends, which leaves them fewer players to want.
    expect(mean(different)).toBeGreaterThanOrEqual(6);
    expect(mean(shared)).toBeLessThanOrEqual(0.3);
  });

  it("does not send every team after the same player", () => {
    const boards = [12, 36, 60, 84, 108].map((made) => {
      const wanted = teams.map(({ seat }) => pickFor(made + 1, seat, picks.slice(0, made)));
      return new Set(wanted).size;
    });
    // Five boards of one draft, so a rough number. The test above plays 24 drafts.
    expect(mean(boards)).toBeGreaterThanOrEqual(3.5);
  });

  it("never spends a first round pick on a player that our rank and ADP both put past round 3", () => {
    const superflex = buildSyntheticPool({ superflex: true });
    for (let draft = 0; draft < 40; draft += 1) {
      const id = `first-${draft}`;
      const dealt = resolveRoomCpu({ roomId: id, override: null, teams });
      // A tempting one: the best scorer in the pool, ranked 31.
      const board = superflex.map((entry) =>
        entry.kind === "player" && entry.overallRank === 31
          ? { ...entry, value: 10000, production: { season: 2026, pointsAboveReplacement: 400 } }
          : entry,
      );
      const first = simulateDraft({
        roomId: id, pool: board, rounds: 20, weights: dealt.weights, format: syntheticFormat(true),
        lineup: dynastyDefaultLineup({ isSuperflex: true }), planForSeat: (seat) => dealt.plans.get(seat)!,
        until: 12,
      });
      expect(Math.max(...first.map((pick) => (pick.kind === "player" ? pick.overallRank : 0)))).toBeLessThanOrEqual(30);
    }
  });

  it("gives the same pick again after an undo", () => {
    for (const pick of [picks[30], picks[75], picks[140]]) {
      expect(pickFor(pick.pickNo, pick.seat, picks.slice(0, pick.pickNo - 1))).toBe(pick.entryId);
    }
  });
});
