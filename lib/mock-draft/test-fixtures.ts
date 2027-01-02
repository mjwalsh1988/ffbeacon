/**
 * Test data for the mock draft: a made up pool shaped like the live board, and a
 * full draft played by the computer. Used by tests only.
 *
 * The position mix, values, tiers, production and pick values follow the FF
 * Beacon superflex and one quarterback dynasty boards read on 2026-12-30, in
 * groups of 40 ranks. The totals are plan 3.3's: QB 100, RB 187, WR 208, TE 124,
 * K 54, DEF 32. Names, ages and ids are invented.
 */

import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { mulberry32, shuffle } from "@/lib/long-shot/random";
import { chooseCpuPick, type CpuPick } from "./cpu";
import { DEFAULT_CPU_WEIGHTS, type RoomCpuWeights } from "./cpu-weights";
import { roundForPick, seatForRoomPick, totalPicks } from "./order";
import { buildRookiePickEntries } from "./rookie-picks";
import {
  playerEntryId,
  savedPickFields,
  type DraftOrderType,
  type FormatChoice,
  type InjuryInfo,
  type LineupSlots,
  type PlayerEntry,
  type PoolEntry,
  type ResolvedCpuPlan,
  type RoomPick,
  type TeamCount,
} from "./types";

type Mix = readonly [qb: number, rb: number, wr: number, te: number];

/** Players at each position per group of 40 ranks. */
const SUPERFLEX_MIX: readonly Mix[] = [
  [15, 6, 17, 2], [7, 14, 14, 5], [6, 15, 14, 5], [6, 8, 19, 7], [4, 10, 17, 9], [6, 11, 16, 7],
  [7, 9, 16, 8], [5, 12, 15, 8], [3, 10, 18, 9], [2, 7, 18, 13], [8, 10, 12, 10], [7, 12, 11, 10],
  [13, 11, 7, 9], [7, 29, 4, 0], [4, 20, 10, 5], [0, 3, 0, 17],
];
const ONE_QB_MIX: readonly Mix[] = [
  [4, 12, 22, 2], [9, 13, 12, 6], [6, 13, 16, 5], [4, 10, 20, 6], [8, 8, 15, 9], [5, 13, 13, 9],
  [5, 9, 20, 6], [8, 10, 14, 8], [9, 8, 15, 8], [4, 9, 21, 6], [10, 10, 9, 11], [13, 10, 9, 8],
  [8, 13, 9, 10], [7, 14, 12, 7], [0, 32, 1, 6], [0, 3, 0, 17],
];

/** Rank and value points on the live curve. The first five are tied at the cap. */
const VALUE_CURVE: readonly (readonly [rank: number, value: number])[] = [
  [5, 10000], [40, 5234], [80, 2806], [120, 2034], [160, 1417], [200, 1063], [240, 659], [280, 385],
  [320, 215], [360, 129], [400, 67], [440, 48], [480, 32], [520, 23], [560, 21], [602, 10],
];
/** The last rank in each value tier. */
const TIER_ENDS = [80, 200, 320, 360, 480];
/** Average points above replacement per group of 40 ranks. */
const PRODUCTION = [124, 50, 3, -30, -41, -65, -94, -99, -102, -122, -129, -132, -143, -141, -133, -133];
const TYPICAL_AGE: Record<DraftPosition, number> = { QB: 28, RB: 25.5, WR: 26.3, TE: 27, K: 29, DEF: 0 };
/** First and last value in each rookie round. */
const ROOKIE_VALUES = [[5700, 3900], [3600, 2650], [2080, 1880], [1500, 1350]] as const;

function valueAtRank(rank: number): number {
  const next = VALUE_CURVE.findIndex(([end]) => rank <= end);
  if (next === 0) return VALUE_CURVE[0][1];
  if (next === -1) return VALUE_CURVE[VALUE_CURVE.length - 1][1];
  const [fromRank, from] = VALUE_CURVE[next - 1];
  const [toRank, to] = VALUE_CURVE[next];
  return Math.round(from + ((to - from) * (rank - fromRank)) / (toRank - fromRank));
}

export interface SyntheticPoolOptions {
  superflex?: boolean;
  teams?: number;
  /** 0 leaves rookie picks out. */
  rookieRounds?: number;
  kickersAndDefenses?: boolean;
  seed?: number;
  /** About one player in seven is hurt: some out for long, some out, some with a history. */
  injuries?: boolean;
  /** Give every player one of the 32 NFL teams, so teammates exist. */
  nflTeams?: boolean;
}

const NO_INJURY: InjuryInfo = {
  status: null, bodyPart: null, startedOn: null, level: null,
  missedBySeason: null, seasonsMissed: 0, limitedHistory: false,
};

/** Drawn from its own seed, so the pool is otherwise the same with and without. */
function hurt(entry: PoolEntry, random: () => number): PoolEntry {
  const roll = random();
  if (entry.kind !== "player" || roll > 0.15) return entry;
  const injury: InjuryInfo =
    roll < 0.04
      ? { ...NO_INJURY, status: "IR", bodyPart: "Knee - ACL" }
      : roll < 0.08
        ? { ...NO_INJURY, status: "Out", bodyPart: "Ankle" }
        : { ...NO_INJURY, level: roll < 0.11 ? 3 : 2 };
  return { ...entry, injury };
}

/** 619 players by rank, plus 86 kickers and defenses and the rookie picks if asked for. */
export function buildSyntheticPool(options: SyntheticPoolOptions = {}): PoolEntry[] {
  const { superflex = true, teams = 12, rookieRounds = 0, kickersAndDefenses = false, seed = 1, injuries = false, nflTeams = false } = options;
  const random = mulberry32(seed);
  const spread = () => random() + random() + random() - 1.5;
  const order: DraftPosition[] = (superflex ? SUPERFLEX_MIX : ONE_QB_MIX).flatMap(([qb, rb, wr, te]) =>
    shuffle(
      [
        ...Array<DraftPosition>(qb).fill("QB"),
        ...Array<DraftPosition>(rb).fill("RB"),
        ...Array<DraftPosition>(wr).fill("WR"),
        ...Array<DraftPosition>(te).fill("TE"),
      ],
      random,
    ),
  );
  if (kickersAndDefenses) {
    order.push(...shuffle([...Array<DraftPosition>(54).fill("K"), ...Array<DraftPosition>(32).fill("DEF")], random));
  }

  const seen = new Map<DraftPosition, number>();
  const players = order.map((position, index): PlayerEntry => {
    const overallRank = index + 1;
    const positionRank = (seen.get(position) ?? 0) + 1;
    seen.set(position, positionRank);
    const group = Math.min(PRODUCTION.length - 1, Math.floor(index / 40));
    const age = Math.max(21, TYPICAL_AGE[position] + spread() * 5.5);
    const ageDecimal = position === "DEF" ? null : Math.round(age * 10) / 10;
    const skill = position !== "K" && position !== "DEF";
    const isRookie = skill && age < 22.6;
    // About one in ten has no figure, nearly all of them deep in the pool.
    const missing = !skill || isRookie || (group >= 10 && random() < 0.3);
    const points = Math.round(PRODUCTION[group] + spread() * 60 + (age - TYPICAL_AGE[position]) * 6);
    const playerId = `00000000-0000-4000-8000-${String(overallRank).padStart(12, "0")}`;
    const tierIndex = TIER_ENDS.findIndex((end) => overallRank <= end);
    return {
      kind: "player",
      entryId: playerEntryId(playerId),
      playerId,
      sleeperId: String(overallRank),
      name: `${position} ${positionRank}`,
      sortName: `${position} ${String(positionRank).padStart(3, "0")}`,
      position,
      // 7 shares no factor with 32, so each team gets players from all over the list.
      nflTeam: nflTeams ? `T${(index * 7 + Math.floor(index / 32)) % 32}` : null,
      ageDecimal,
      isRookie,
      value: valueAtRank(overallRank),
      overallRank,
      positionRank,
      tier: tierIndex === -1 ? TIER_ENDS.length + 1 : tierIndex + 1,
      adp: null,
      production: missing ? null : { season: 2026, pointsAboveReplacement: points },
      stats: null,
      injury: null,
    };
  });

  const rookiePicks = buildRookiePickEntries(2027, teams, rookieRounds, ({ round, slot }) => {
    const [first, last] = ROOKIE_VALUES[round - 1];
    return Math.round(first + ((last - first) * (slot - 1)) / (teams - 1));
  });
  const hurtBy = mulberry32(seed + 1000);
  return [...(injuries ? players.map((entry) => hurt(entry, hurtBy)) : players), ...rookiePicks];
}

export function syntheticFormat(superflex: boolean, tePremium = false): FormatChoice {
  return {
    slug: `dynasty-ppr${tePremium ? "-tep" : ""}${superflex ? "-sflex" : tePremium ? "" : "-std"}`,
    displayName: "Test format",
    scoringType: "ppr",
    isSuperflex: superflex,
    isTePremium: tePremium,
    tePremiumBonus: tePremium ? 0.5 : 0,
  };
}

export interface SimulatedDraftOptions {
  roomId: string;
  pool: readonly PoolEntry[];
  format: FormatChoice;
  lineup: LineupSlots;
  teams?: TeamCount;
  rounds?: number;
  draftOrder?: DraftOrderType;
  planForSeat?: (seat: number) => ResolvedCpuPlan;
  weights?: RoomCpuWeights;
  /** Stop after this many picks. */
  until?: number;
  /** Called with each choice before it is committed. */
  onPick?: (choice: CpuPick, pickNo: number, seat: number) => void;
}

/** A whole draft with a computer in every seat. */
export function simulateDraft(options: SimulatedDraftOptions): RoomPick[] {
  const { roomId, pool, format, lineup, teams = 12, rounds = 20, draftOrder = "snake" } = options;
  const weights = options.weights ?? DEFAULT_CPU_WEIGHTS;
  const settings = { teams, rounds, lineup, draftOrder };
  const picks: RoomPick[] = [];
  const last = options.until ?? totalPicks(teams, rounds);
  for (let pickNo = 1; pickNo <= last; pickNo += 1) {
    const seat = seatForRoomPick(pickNo, teams, draftOrder);
    const plan = options.planForSeat?.(seat);
    const choice = chooseCpuPick({ roomId, kind: "dynasty-startup", pickNo, seat, settings, format, pool, picks, weights, plan });
    if (!choice) break;
    options.onPick?.(choice, pickNo, seat);
    picks.push({
      ...savedPickFields(choice.entry),
      pickNo,
      round: roundForPick(pickNo, teams),
      seat,
      seq: pickNo,
      pickedAt: "2026-12-30T12:00:00.000Z",
      madeBy: "computer",
      changed: false,
    });
  }
  return picks;
}
