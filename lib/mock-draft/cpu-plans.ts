/**
 * Settling a room's computer teams once, when the draft starts (plan section 12.17).
 *
 * Owns the weights a room freezes and which mode each random team gets. Modes are
 * dealt, not rolled, so they are spread evenly and a room never ends up with one mode
 * everywhere, inside the fewest and most a mode declares (dealLimits). The deal comes
 * from the room id and the computer teams at the start, and is stored, so nothing done
 * during the draft can change it. Pure.
 */

import { shuffle } from "@/lib/long-shot/random";
import { CPU_MODES, offeredCpuModes, RANDOM_CPU_PLAN, type CpuMode } from "./cpu-modes";
import { DEFAULT_CPU_WEIGHTS, mergeCpuWeights, type RoomCpuWeights } from "./cpu-weights";
import { roomRandom } from "./seed";
import type { CpuPlan, CpuWeights, DraftKindSlug, ResolvedCpuPlan } from "./types";

/**
 * A mode for each of `count` random teams, first team first. byHand holds the modes of
 * the computer teams the room owner set, which count toward each mode's dealLimits.
 *
 * Modes are dealt in shuffled runs of one each, so they stay within one team of each
 * other. A mode at its most is passed over, unless every mode is. Then, mode by mode in
 * list order, one short of its fewest takes a place from the mode with the most to spare.
 * With one computer team in the room there are no limits.
 */
export function dealCpuModes(
  roomId: string,
  count: number,
  modes: readonly CpuMode[],
  byHand: readonly string[] = [],
): ResolvedCpuPlan[] {
  const dealable = modes.filter((mode) => mode.inRandomDeal);
  if (dealable.length === 0) throw new Error("no computer mode can be dealt");
  const random = roomRandom(roomId, "plan", 0);
  const limited = count + byHand.length >= 2;
  /** How many more of these the random teams owe, or may still take. */
  const left = (mode: CpuMode, limit: "min" | "max", none: number) => {
    const most = limited ? mode.dealLimits?.[limit] : undefined;
    return most === undefined ? none : Math.max(0, most - byHand.filter((slug) => slug === mode.slug).length);
  };
  const dealt: ResolvedCpuPlan[] = [];
  const taken = (mode: CpuMode) => dealt.filter((slug) => slug === mode.slug).length;
  const hasRoom = (mode: CpuMode) => taken(mode) < left(mode, "max", Infinity);

  while (dealt.length < count) {
    for (const mode of shuffle(dealable, random)) {
      if (dealt.length < count && (hasRoom(mode) || !dealable.some(hasRoom))) dealt.push(mode.slug);
    }
  }

  // The fewest that fit, filled in list order when there are too few random teams.
  const owed = dealable.flatMap((mode) => Array<string>(left(mode, "min", 0)).fill(mode.slug)).slice(0, count);
  const spare = (mode: CpuMode) => taken(mode) - owed.filter((slug) => slug === mode.slug).length;
  for (const mode of dealable) {
    while (spare(mode) < 0) {
      // Short of one here means another has one over, as owed is never above count.
      const most = Math.max(...dealable.map(spare));
      const givers = new Set(dealable.filter((other) => spare(other) === most).map(({ slug }) => slug));
      const places = dealt.flatMap((slug, place) => (givers.has(slug) ? [place] : []));
      dealt[places[Math.floor(random() * places.length)]] = mode.slug;
    }
  }
  return dealt;
}

export interface RoomCpuInput {
  roomId: string;
  /** App code always sends it (kind-calls.test.ts), so a new draft kind never gets another's modes. */
  kind?: DraftKindSlug;
  /** The room's format, for modes that are not offered in every one. */
  formatSlug?: string;
  /** The draft kind's cpuProfile. Left out means the default weights. */
  base?: Readonly<CpuWeights>;
  /** The admin override as stored. A bad one is ignored as a whole. */
  override: unknown;
  /** Every computer team, with the plan the owner chose. */
  teams: readonly { seat: number; plan: CpuPlan }[];
  modes?: readonly CpuMode[];
}

export interface RoomCpu {
  /**
   * The final weights for chooseCpuPick. One set serves the room: it holds the profile
   * of every mode, because a team can be taken over by the computer mid-draft.
   */
  weights: RoomCpuWeights;
  /** The mode each computer team keeps for the whole draft, by seat. */
  plans: Map<number, ResolvedCpuPlan>;
}

/**
 * Everything the computer drafter needs for a room. Call it once, at room start,
 * and store the result. Working it out again later could pick up an admin change
 * mid-draft, which would alter later picks and break replay.
 */
export function resolveRoomCpu({
  roomId,
  kind = "dynasty-startup",
  formatSlug,
  base = DEFAULT_CPU_WEIGHTS,
  override,
  teams,
  modes = CPU_MODES,
}: RoomCpuInput): RoomCpu {
  const ordered = [...teams].sort((a, b) => a.seat - b.seat);
  const isRandom = (plan: CpuPlan) => plan === RANDOM_CPU_PLAN || !modes.some(({ slug }) => slug === plan);
  const deal = dealCpuModes(
    roomId,
    ordered.filter(({ plan }) => isRandom(plan)).length,
    offeredCpuModes(kind, formatSlug, modes),
    ordered.filter(({ plan }) => !isRandom(plan)).map(({ plan }) => plan),
  );
  let next = 0;
  return {
    weights: mergeCpuWeights(base, override),
    plans: new Map(ordered.map(({ seat, plan }) => [seat, isRandom(plan) ? deal[next++] : plan])),
  };
}
