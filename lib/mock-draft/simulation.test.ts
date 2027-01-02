/**
 * Whole mock drafts with a computer in every seat: what "good enough" means
 * (plan section 9.4). Runs on the made up pool from test-fixtures.ts.
 *
 * A normal run plays a few drafts per combination. Set MOCK_DRAFT_SIM_FULL to
 * play the plan's 200, or to a number of drafts, and print the measured numbers
 * behind the bounds.
 *
 * The limits here are written out from the plan and never imported, so a change to
 * the engine's own numbers fails a test.
 *
 * The made up pool has no separate tight end premium values, so those two
 * formats differ from their plain ones only by the computer's need nudge.
 */

import { describe, expect, it } from "vitest";
import { isOutNow } from "./availability";
import { getCpuMode } from "./cpu-modes";
import { resolveRoomCpu } from "./cpu-plans";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { buildTeamRoster } from "./roster";
import { buildSyntheticPool, simulateDraft, syntheticFormat, type SimulatedDraftOptions } from "./test-fixtures";
import {
  TEAM_COUNT_OPTIONS,
  type CpuPlan,
  type DraftOrderType,
  type PoolEntry,
  type ResolvedCpuPlan,
  type RoomPick,
  type TeamCount,
} from "./types";

const FULL = Boolean(process.env.MOCK_DRAFT_SIM_FULL);
const asked = Number(process.env.MOCK_DRAFT_SIM_FULL);
const FULL_DRAFTS = asked > 1 ? asked : 200;
/** Drafts per format and team count. */
const DRAFTS = FULL ? FULL_DRAFTS : 6;
/** Drafts per format for the averages. */
const SAMPLE = FULL ? FULL_DRAFTS : 24;
/** Drafts per format in rooms where every team has the same plan. */
const PLAN_SAMPLE = FULL ? FULL_DRAFTS : 8;
const TIMEOUT = FULL ? 3_600_000 : 60_000;

const TOP_RANKS = 150;
/**
 * How far the top 150 land from their rank on average: median, 90th percentile, worst.
 * Teams wait on quarterbacks and tight ends, so those go later and everyone else a little
 * sooner. They are held apart, or one group would hide a drift of the other. Measured over
 * 100 drafts a format, the widest format of each mode, with about a fifth or more of room on top.
 * Backs and receivers: random 5.2, 11.4, 13.9; competitor 11.0, 16.9, 36.6; balanced 5.3,
 * 10.2, 12.3; rebuilder 8.4, 14.8, 16.4. Quarterbacks and tight ends: 11.2, 17.0, 26.5;
 * 9.2, 25.5, 34.8; 11.2, 17.5, 23.8; 13.0, 20.9, 26.6. A room of competitors strays
 * furthest: they all let the same young players fall, which is the point of the mode.
 */
type DriftBounds = Record<CpuPlan, { median: number; p90: number; worst: number }>;
const DRIFT_BOUNDS: DriftBounds = {
  mix: { median: 6.5, p90: 14, worst: 17 },
  win_now: { median: 13.5, p90: 20, worst: 44 },
  balanced: { median: 7, p90: 12.5, worst: 17 },
  rebuild: { median: 9.5, p90: 18.5, worst: 20 },
};
const WAITING_DRIFT_BOUNDS: DriftBounds = {
  mix: { median: 15, p90: 23, worst: 32 },
  win_now: { median: 12.5, p90: 29, worst: 40 },
  balanced: { median: 15.5, p90: 22, worst: 28.5 },
  rebuild: { median: 17, p90: 28.5, worst: 32 },
};
/** Extra quarterbacks a superflex draft takes in rounds 1 to 3, per draft, 12 teams. Measured: 8.1. */
const MIN_EXTRA_QBS = 5.5;
const MAX_EXTRA_QBS = 10.5;
/** Teams with a full lineup by its size plus one round, rookie picks off. */
const MIN_FULL_EARLY = 0.85;
/** Teams whose last starting spot waits for the deadline, rookie picks on. */
const MAX_FULL_LATE = 0.25;

const FORMATS = [
  { name: "1QB", superflex: false, tePremium: false },
  { name: "superflex", superflex: true, tePremium: false },
  { name: "superflex TE premium", superflex: true, tePremium: true },
  { name: "1QB TE premium", superflex: false, tePremium: true },
] as const;
type Format = (typeof FORMATS)[number];

const pools = new Map<string, PoolEntry[]>();

function poolFor(superflex: boolean, teams: number, rookiePicks: boolean, injuries = false): PoolEntry[] {
  const key = `${superflex}:${teams}:${rookiePicks}:${injuries}`;
  let pool = pools.get(key);
  if (!pool) {
    pool = buildSyntheticPool({ superflex, teams, rookieRounds: rookiePicks ? 4 : 0, injuries });
    pools.set(key, pool);
  }
  return pool;
}

interface Room {
  roomId: string;
  format: Format;
  /** The plan the owner gave every seat. */
  plan?: CpuPlan;
  teams?: TeamCount;
  rounds?: number;
  rookiePicks?: boolean;
  draftOrder?: DraftOrderType;
  /** Play on the pool where about one player in seven is hurt. */
  injuries?: boolean;
}

/** A room as the server would start it, weights and plans frozen. */
function optionsFor(room: Room) {
  const { roomId, format, plan = "mix", teams = 12, rounds = 20, rookiePicks = false, draftOrder, injuries } = room;
  const seats = Array.from({ length: teams }, (_, i) => ({ seat: i + 1, plan }));
  const { weights, plans } = resolveRoomCpu({ roomId, override: null, teams: seats });
  return {
    roomId,
    pool: poolFor(format.superflex, teams, rookiePicks, injuries),
    format: syntheticFormat(format.superflex, format.tePremium),
    lineup: dynastyDefaultLineup({ isSuperflex: format.superflex }),
    teams,
    rounds,
    draftOrder,
    weights,
    planForSeat: (seat: number) => plans.get(seat) ?? "balanced",
  } satisfies SimulatedDraftOptions;
}

const lineupSize = (superflex: boolean) => (superflex ? 10 : 9);

function positionLimit(position: "QB" | "RB" | "WR" | "TE", rounds: number, superflex: boolean): number {
  const half = Math.floor(rounds / 2);
  // One quarterback leagues this deep carry a third.
  if (position === "QB") return Math.min(half, superflex ? 4 : rounds >= 28 ? 3 : 2);
  // A team rounds up past half only when its lineup needs it, which none here does.
  return position === "TE" ? Math.min(half, 3) : half;
}

const WRITTEN_LIMITS: Record<string, { rookieShare: number; openLimit: number; hurtLimit: number }> = {
  win_now: { rookieShare: 0.1, openLimit: 0, hurtLimit: 1 },
  balanced: { rookieShare: 0.2, openLimit: 1, hurtLimit: 2 },
  rebuild: { rookieShare: 0.3, openLimit: 2, hurtLimit: 2 },
};

/** Written out for the first three modes. A mode added since is held to its own profile. */
function limitsOf(plan: ResolvedCpuPlan) {
  const { rookiePicks, maxOut } = getCpuMode(plan)!.profile;
  return (
    WRITTEN_LIMITS[plan] ?? {
      rookieShare: rookiePicks.maxShare, openLimit: rookiePicks.maxWhileOpen, hurtLimit: maxOut.total,
    }
  );
}

/** The round in which a team fills its last starting spot, or Infinity. */
function roundFull(picks: readonly RoomPick[], seat: number, options: ReturnType<typeof optionsFor>): number {
  const mine = picks.filter((p) => p.seat === seat);
  for (let round = 1; round <= options.rounds; round += 1) {
    const roster = buildTeamRoster(options.lineup, mine.filter((p) => p.round <= round));
    if (roster.openStarterCount === 0) return round;
  }
  return Infinity;
}

/** Every rule of plans 9.3 and 9.4 that a finished draft breaks. Empty when none. */
function problemsIn(picks: readonly RoomPick[], options: ReturnType<typeof optionsFor>): string[] {
  const { roomId, teams, rounds, format } = options;
  const problems: string[] = [];
  // simulateDraft stops early only when chooseCpuPick returns null.
  if (picks.length !== teams * rounds) problems.push(`${roomId}: stopped after ${picks.length} picks`);
  // Every rookie pick of a class shares one entry id, so those are counted instead.
  const players = picks.filter((p) => p.kind === "player");
  if (new Set(players.map((p) => p.entryId)).size !== players.length) problems.push(`${roomId}: duplicate pick`);
  const onOffer = options.pool.filter((entry) => entry.kind === "rookie_pick").length;
  if (picks.length - players.length > onOffer) problems.push(`${roomId}: more rookie picks than exist`);

  const out = new Set(options.pool.filter(isOutNow).map((entry) => entry.entryId));

  const fullBy = Math.min(rounds, lineupSize(format.isSuperflex) + 3);
  for (let seat = 1; seat <= teams; seat += 1) {
    const mine = picks.filter((p) => p.seat === seat);
    const where = `${roomId} seat ${seat}`;
    if (mine.length !== rounds) problems.push(`${where}: ${mine.length} picks`);

    const full = roundFull(picks, seat, options);
    if (full > fullBy) problems.push(`${where}: a starting spot is open after round ${fullBy}`);

    for (const position of ["QB", "RB", "WR", "TE"] as const) {
      const have = mine.filter((p) => p.kind === "player" && p.position === position).length;
      const max = positionLimit(position, rounds, format.isSuperflex);
      if (have > max) problems.push(`${where}: ${have} at ${position}, limit ${max}`);
      const min = rounds < 20 ? 0 : { QB: format.isSuperflex ? 2 : 1, RB: 4, WR: 4, TE: 1 }[position];
      if (have < min) problems.push(`${where}: only ${have} at ${position}`);
    }

    const plan: ResolvedCpuPlan = options.planForSeat(seat);
    const { rookieShare, openLimit, hurtLimit } = limitsOf(plan);
    // A hair over, or 0.3 of 20 rounds comes to 5.999.
    const rookieLimit = Math.floor(rounds * rookieShare + 1e-6);
    const hurt = mine.filter((p) => out.has(p.entryId));
    const mostHurt = hurtLimit + Math.max(0, Math.floor((rounds - 20) / 5));
    if (hurt.length > mostHurt) problems.push(`${where}: ${hurt.length} hurt players, limit ${mostHurt}`);
    const earlyHurt = hurt.filter((p) => p.round <= 10).length;
    if (earlyHurt > 1) problems.push(`${where}: ${earlyHurt} hurt players in 10 rounds`);
    const whileOpen = mine.filter((p) => p.kind === "rookie_pick" && p.round < full).length;
    if (whileOpen > openLimit) problems.push(`${where}: ${whileOpen} rookie picks before the lineup was full`);

    let rookies = 0;
    let run = 0;
    let longest = 0;
    for (const pick of mine) {
      run = pick.kind === "rookie_pick" ? run + 1 : 0;
      if (pick.kind === "rookie_pick") rookies += 1;
      longest = Math.max(longest, run);
    }
    if (rookies > rookieLimit) problems.push(`${where}: ${rookies} rookie picks, limit ${rookieLimit}`);
    if (longest > 3) problems.push(`${where}: ${longest} rookie picks in a row`);
  }
  return problems;
}

/** Lets the test runner breathe during a long full run. */
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

function report(line: string): void {
  if (FULL) process.stdout.write(`${line}\n`);
}

describe.each(FORMATS)("full drafts, $name", (format) => {
  it.each(TEAM_COUNT_OPTIONS)(
    "keep every rule with %i teams",
    async (teams) => {
      const problems: string[] = [];
      for (let i = 0; i < DRAFTS; i += 1) {
        // Rookie picks on in one draft, off in the next.
        const rookiePicks = i % 2 === 0;
        // And hurt players on the board in every other pair.
        const injuries = i % 4 >= 2;
        const options = optionsFor({ roomId: `${format.name}-${teams}-${i}`, format, teams, rookiePicks, injuries });
        const picks = simulateDraft(options);
        problems.push(...problemsIn(picks, options));
        if (!rookiePicks && picks.some((p) => p.kind === "rookie_pick")) problems.push(`${options.roomId}: rookie pick`);
        if (i % 10 === 9) await breathe();
      }
      report(`rules: ${format.name}, ${teams} teams, ${DRAFTS} drafts, ${problems.length} problems`);
      expect(problems.slice(0, 20)).toEqual([]);
    },
    TIMEOUT,
  );
});

describe.each(FORMATS.filter((f) => !f.tePremium))("room sizes, $name", (format) => {
  it.each([10, 20, 30])(
    "keeps every rule over %i rounds, rookie picks on and off",
    (rounds) => {
      for (const teams of [10, 16] as const) {
        for (const rookiePicks of [false, true]) {
          for (let i = 0; i < 4; i += 1) {
            const roomId = `${format.name}-${teams}x${rounds}-${rookiePicks}-${i}`;
            const options = optionsFor({ roomId, format, teams, rounds, rookiePicks, injuries: i >= 2 });
            const picks = simulateDraft(options);
            expect(problemsIn(picks, options)).toEqual([]);
            // With about as many starting spots as rounds, every pick may have to be a starter.
            if (!rookiePicks || rounds >= 20) {
              expect(picks.some((p) => p.kind === "rookie_pick")).toBe(rookiePicks);
            }
          }
        }
      }
    },
    TIMEOUT,
  );
});

interface Sample {
  drafts: number;
  /** Mean pick number of each player, by FF Beacon rank. */
  meanPick: Map<number, { mean: number; drafts: number }>;
  /** Top 150 players nobody took, for each draft that left any. */
  leftOver: number[][];
  /** Quarterbacks taken in rounds 1 to 3, per draft. */
  earlyQbs: number;
  /** Tight ends taken in rounds 1 to 6, per draft. */
  earlyTes: number;
  /** The round each team filled its lineup. */
  fullRounds: number[];
  problems: string[];
}

const samples = new Map<string, Promise<Sample>>();

/** 12 teams and 20 rounds. Pick numbers only mean something with rookie picks off. */
function sampleFor(format: Format, plan: CpuPlan = "mix", rookiePicks = false): Promise<Sample> {
  const key = `${format.name}-${plan}-${rookiePicks}`;
  let held = samples.get(key);
  if (!held) {
    held = (async () => {
      const drafts = plan === "mix" && !rookiePicks ? SAMPLE : PLAN_SAMPLE;
      const totals = new Map<number, { sum: number; drafts: number }>();
      const fullRounds: number[] = [];
      const problems: string[] = [];
      const leftOver: number[][] = [];
      let earlyQbs = 0;
      let earlyTes = 0;
      for (let i = 0; i < drafts; i += 1) {
        // A format and its TE premium twin share rooms, so only the nudge tells them apart.
        const roomId = `sample-${format.superflex}-${plan}-${rookiePicks}-${i}`;
        const options = optionsFor({ roomId, format, plan, rookiePicks });
        const picks = simulateDraft(options);
        problems.push(...problemsIn(picks, options));
        for (let seat = 1; seat <= 12; seat += 1) fullRounds.push(roundFull(picks, seat, options));
        for (const pick of picks) {
          if (pick.kind !== "player") continue;
          if (pick.round <= 3 && pick.position === "QB") earlyQbs += 1;
          if (pick.round <= 6 && pick.position === "TE") earlyTes += 1;
          const total = totals.get(pick.overallRank) ?? { sum: 0, drafts: 0 };
          totals.set(pick.overallRank, { sum: total.sum + pick.pickNo, drafts: total.drafts + 1 });
        }
        const ranks = new Set(picks.map((pick) => (pick.kind === "player" ? pick.overallRank : 0)));
        const left = Array.from({ length: TOP_RANKS }, (_, n) => n + 1).filter((rank) => !ranks.has(rank));
        if (left.length > 0) leftOver.push(left);
        if (i % 10 === 9) await breathe();
      }
      return {
        drafts,
        leftOver,
        meanPick: new Map([...totals].map(([rank, t]) => [rank, { mean: t.sum / t.drafts, drafts: t.drafts }])),
        earlyQbs: earlyQbs / drafts,
        earlyTes: earlyTes / drafts,
        fullRounds,
        problems,
      };
    })();
    samples.set(key, held);
  }
  return held;
}

const shareOf = (rounds: readonly number[], test: (round: number) => boolean) =>
  rounds.filter(test).length / rounds.length;

const PLAIN_FORMATS = FORMATS.filter((f) => !f.tePremium);
const PLAN_ROOMS = (["win_now", "balanced", "rebuild"] as const).flatMap((plan) =>
  PLAIN_FORMATS.map((format) => ({ name: format.name, plan, format })),
);
const ALL_ROOMS = [...FORMATS.map((format) => ({ name: format.name, plan: "mix" as const, format })), ...PLAN_ROOMS];

describe.each(ALL_ROOMS)("how the board falls, $name, every team on $plan", ({ name, plan, format }) => {
  it(
    "keeps every rule and fills most lineups within a round of their size",
    async () => {
      const { problems, fullRounds } = await sampleFor(format, plan);
      const early = shareOf(fullRounds, (round) => round <= lineupSize(format.superflex) + 1);
      report(`lineups: ${name}, ${plan}, full by size plus 1 ${(early * 100).toFixed(1)}%`);
      expect(problems.slice(0, 20)).toEqual([]);
      expect(early).toBeGreaterThanOrEqual(MIN_FULL_EARLY);
    },
    TIMEOUT,
  );

  it(
    "takes the top 150 near their FF Beacon rank",
    async () => {
      const { meanPick, drafts, leftOver } = await sampleFor(format, plan);
      const spots = new Map(
        poolFor(format.superflex, 12, false).flatMap((e) => (e.kind === "player" ? [[e.overallRank, e.position] as const] : [])),
      );
      const drifts: { rank: number; drift: number; waits: boolean }[] = [];
      const notAlwaysTaken: number[] = [];
      for (let rank = 1; rank <= TOP_RANKS; rank += 1) {
        const found = meanPick.get(rank);
        if (!found || found.drafts < drafts) notAlwaysTaken.push(rank);
        const waits = spots.get(rank) === "QB" || spots.get(rank) === "TE";
        if (found) drifts.push({ rank, drift: found.mean - rank, waits });
      }
      const spread = (waits: boolean) => {
        const sorted = drifts.filter((d) => d.waits === waits).map((d) => Math.abs(d.drift)).sort((a, b) => a - b);
        const at = (share: number) => sorted[Math.floor((sorted.length - 1) * share)];
        return { median: at(0.5), p90: at(0.9), worst: at(1) };
      };
      const others = spread(false);
      const waited = spread(true);
      const figures = (s: typeof others) => `${s.median.toFixed(1)}, ${s.p90.toFixed(1)}, ${s.worst.toFixed(1)}`;
      report(
        `drift: ${name}, ${plan}, backs and receivers ${figures(others)}; quarterbacks and tight ends ${figures(waited)}; ` +
          `not always taken ${notAlwaysTaken.length}, drafts with one left over ${leftOver.length}`,
      );
      // Teams stop at two quarterbacks in 1QB and the pool has 22 in the top 150, so two teams
      // that take a later one leave two of these. Rare, and never anyone else.
      const isLateQb = (rank: number) =>
        !format.superflex &&
        rank >= 120 &&
        poolFor(false, 12, false).some((e) => e.kind === "player" && e.overallRank === rank && e.position === "QB");
      expect(notAlwaysTaken.filter((rank) => !isLateQb(rank))).toEqual([]);
      if (plan === "mix") {
        expect(Math.max(0, ...leftOver.map((ranks) => ranks.length))).toBeLessThanOrEqual(2);
        expect(leftOver.length).toBeLessThanOrEqual(drafts < 100 ? 1 : drafts / 100);
      } else {
        // Every team wants the same older passers here, so a young one may stay. Twelve teams
        // hold 24, and over 200 drafts on Competitor it was always one of two, with never more
        // than one left in a draft. The engine before MD-T138 left one of them as well.
        expect(notAlwaysTaken.length).toBeLessThanOrEqual(2);
        expect(Math.max(0, ...leftOver.map((ranks) => ranks.length))).toBeLessThanOrEqual(1);
      }
      for (const [found, bounds] of [
        [others, DRIFT_BOUNDS[plan]],
        [waited, WAITING_DRIFT_BOUNDS[plan]],
      ] as const) {
        expect(found.median).toBeLessThanOrEqual(bounds.median);
        expect(found.p90).toBeLessThanOrEqual(bounds.p90);
        expect(found.worst).toBeLessThanOrEqual(bounds.worst);
      }
    },
    TIMEOUT,
  );
});

describe.each(PLAIN_FORMATS)("with rookie picks on, $name", (format) => {
  it.each(["mix", "win_now", "balanced", "rebuild"] as const)(
    "keeps every rule and few lineups wait for the deadline, every team on %s",
    async (plan) => {
      const { problems, fullRounds } = await sampleFor(format, plan, true);
      const late = shareOf(fullRounds, (round) => round >= lineupSize(format.superflex) + 3);
      report(`rookie picks on: ${format.name}, ${plan}, full only at the deadline ${(late * 100).toFixed(1)}%`);
      expect(problems.slice(0, 20)).toEqual([]);
      expect(late).toBeLessThanOrEqual(MAX_FULL_LATE);
    },
    TIMEOUT,
  );
});

describe("what a format changes", () => {
  const mixed = (superflex: boolean, tePremium: boolean) =>
    sampleFor(FORMATS.find((f) => f.superflex === superflex && f.tePremium === tePremium)!);

  it.each([false, true])(
    "takes more quarterbacks early in superflex, TE premium %s",
    async (tePremium) => {
      const [superflex, oneQb] = await Promise.all([mixed(true, tePremium), mixed(false, tePremium)]);
      const extra = superflex.earlyQbs - oneQb.earlyQbs;
      report(
        `early QBs: TE premium ${tePremium}, superflex ${superflex.earlyQbs.toFixed(2)}, ` +
          `1QB ${oneQb.earlyQbs.toFixed(2)}, extra ${extra.toFixed(2)}`,
      );
      expect(extra).toBeGreaterThanOrEqual(MIN_EXTRA_QBS);
      expect(extra).toBeLessThanOrEqual(MAX_EXTRA_QBS);
    },
    TIMEOUT,
  );

  it.each([false, true])(
    "takes more tight ends early in TE premium, superflex %s",
    async (superflex) => {
      const [premium, plain] = await Promise.all([mixed(superflex, true), mixed(superflex, false)]);
      report(
        `early TEs: superflex ${superflex}, TE premium ${premium.earlyTes.toFixed(2)}, plain ${plain.earlyTes.toFixed(2)}`,
      );
      // The made up players are worth the same in both, and the standard nudge is 1, so what is left
      // is small: 7.3 against 6.9 and 6.8 against 6.7 over 100 drafts. A short run can tie. On real
      // values, which hold the premium, early-rounds.test.ts asks for more.
      expect(premium.earlyTes).toBeGreaterThan(plain.earlyTes - (FULL ? 0 : 0.5));
    },
    TIMEOUT,
  );
});

describe("replay and draft order", () => {
  const superflex = FORMATS[1];

  it("reproduces a draft pick for pick from the same room", () => {
    const room: Room = { roomId: "replay", format: superflex, rookiePicks: true };
    const first = simulateDraft(optionsFor(room));
    expect(first).toHaveLength(240);
    expect(simulateDraft(optionsFor(room))).toEqual(first);
    const other = simulateDraft(optionsFor({ ...room, roomId: "replay-2" }));
    expect(other.map((p) => p.entryId)).not.toEqual(first.map((p) => p.entryId));
  });

  const up = Array.from({ length: 12 }, (_, i) => i + 1);
  const down = [...up].reverse();

  it.each([
    // Rounds 1 to 5 as written out in plan 12.14.
    { draftOrder: "snake_3rr", rounds: [up, down, down, up, down] },
    { draftOrder: "snake", rounds: [up, down, up, down, up] },
    { draftOrder: "linear", rounds: [up, up, up, up, up] },
  ] as const)("plays a full $draftOrder draft in seat order", ({ draftOrder, rounds }) => {
    const options = optionsFor({ roomId: draftOrder, format: superflex, rookiePicks: true, draftOrder });
    const picks = simulateDraft(options);
    expect(problemsIn(picks, options)).toEqual([]);
    rounds.forEach((seats, i) => {
      expect(picks.filter((p) => p.round === i + 1).map((p) => p.seat)).toEqual(seats);
    });
    // From round 4 on, 3RR alternates with round 4 running 1 to 12, and snake with it running 12 to 1.
    for (let round = 6; round <= 20; round += 1) {
      const even = round % 2 === 0;
      const forward = draftOrder === "linear" || (draftOrder === "snake_3rr" ? even : !even);
      expect(picks.filter((p) => p.round === round).map((p) => p.seat)).toEqual(forward ? up : down);
    }
  });
});
