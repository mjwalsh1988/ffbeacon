/**
 * The computer drafter's settings (plan sections 9.3 and 12.17).
 *
 * Owns the allowed range of every number, checking an admin override, and laying a
 * stored override over the code defaults. The shared defaults live with the draft
 * kind (cpuProfile) and each mode's with the mode (cpu-modes). One jsonb object holds
 * the changes: a missing field takes the default, and a stored object that no longer
 * checks out falls back to the defaults as a whole. Numbers stored for a mode that no
 * longer exists are ignored. Pure.
 *
 * A room settles its weights once, when the draft starts (resolveRoomCpu in
 * cpu-plans.ts), and keeps them. An admin change then only reaches new rooms.
 */

import { CPU_MODES, cpuModeProfiles } from "./cpu-modes";
import { modeRules } from "./cpu-modes/tuning";
import { DYNASTY_CPU_WEIGHTS } from "./kinds/dynasty-startup";
import type { CpuWeights } from "./types";

/** The weights a room drafts with. */
export type RoomCpuWeights = CpuWeights;

/**
 * The shared numbers and every registered mode's, whichever draft kind offers it. The
 * admin page reads and saves over these, so no mode's numbers can be dropped. A room
 * uses its own kind's cpuProfile.
 */
export const DEFAULT_CPU_WEIGHTS: Readonly<RoomCpuWeights> = { ...DYNASTY_CPU_WEIGHTS, modes: cpuModeProfiles() };

export interface WeightRule {
  /** Where the number sits in CpuWeights, such as "maxTe" or "topPickOdds.0". */
  path: string;
  /** Plain words for the admin form and its errors. */
  label: string;
  help: string;
  /** The admin heading it sits under: a SHARED_GROUPS id, or "modes." and a mode's slug. */
  group: string;
  /** For a mode's number: the MODE_PARTS heading inside it. */
  part?: string;
  min: number;
  max: number;
  whole?: boolean;
}

/** The admin headings for the numbers every mode shares. */
export const SHARED_GROUPS = [
  { id: "odds", title: "Chances of the top three options" },
  { id: "limits", title: "Roster limits" },
  { id: "judging", title: "Judging players" },
  { id: "rules", title: "Draft length and season" },
] as const;

type SharedGroup = (typeof SHARED_GROUPS)[number]["id"];

const rule = (
  group: SharedGroup,
  path: string,
  min: number,
  max: number,
  label: string,
  help: string,
): WeightRule => ({ group, path, min, max, label, help });
const count = (...args: Parameters<typeof rule>): WeightRule => ({ ...rule(...args), whole: true });

const TAKES_NO_MORE = "A computer team never takes more than this.";

export const SHARED_WEIGHT_RULES: readonly WeightRule[] = [
  count("judging", "scoutCount", 3, 200, "Players looked at per pick", "How many of the best players left a team looks at, before its own opinion of them."),
  count("judging", "candidateCount", 3, 100, "Players considered per pick", "How many of those it weighs up for the pick."),
  rule("judging", "superflexQbNudge", 0.5, 3, "Quarterback need in superflex", "1 is no change. Above 1 takes quarterbacks sooner in superflex."),
  rule("judging", "tePremiumTeNudge", 0.5, 3, "Tight end need in tight end premium", "1 is no change. Above 1 takes tight ends sooner when they score extra."),
  rule("judging", "tePremiumStarShare", 0.5, 1, "Worth of a star tight end in tight end premium", "Our values already pay him extra there. 0.88 takes 12 percent off, so he is rarely the first pick. 1 is no change."),
  rule("judging", "starLead", 1, 5, "How far a star quarterback or tight end stands out", "1.6 means worth 1.6 times a middle starter in a 12 team league. Teams take a star on value and can wait on the rest."),
  rule("judging", "waitLeft", 0.5, 20, "Good options left that let a team wait", "A team waits on a quarterback or tight end while it expects this many good ones at its next pick, and less with fewer."),
  rule("judging", "waitRounds", 0.1, 30, "Rounds a team waits, with two spots to start", "Past his price, halfway between our rank and ADP. Covers quarterbacks in superflex. A lower number takes them sooner."),
  rule("judging", "waitRoundsOneSpot", 0.1, 30, "Rounds a team waits, with one spot to start", "The same for a position with one starting spot, such as tight end, or quarterback without superflex."),
  rule("judging", "runPull", 0, 1, "How much a run draws teams in", "0.2 means a team gives up to 20 percent of its patience when others keep taking quarterbacks or tight ends. 0 means a run changes nothing."),
  count("judging", "runTurnsAt", 1, 32, "Picks in a row before teams let a run go by", "After this many quarterbacks or tight ends in a row, the next teams look elsewhere. A higher number allows longer runs."),
  rule("judging", "roomPatienceSpread", 0, 1, "How much patience differs between rooms", "0.3 makes a whole room up to 30 percent more or less patient, and up to 1.5 rounds later or sooner, so runs come early in some drafts and late in others. 0 is no difference."),
  rule("judging", "topFallSpread", 0, 1, "How much a first round player's longest fall differs", "1 moves the limit in each mode from 0.6 to 2 times its number, by player and room. The best three never fall further than the number itself. 0 is the same pick in every draft."),
  count("judging", "maxReachTierBreak", 0, 10, "Value tiers a pick may drop before the reach penalty", "How far down the value groups a pick may go before it is marked down."),
  rule("judging", "valueOverrideRatio", 0.01, 2, "Value lead that beats lineup need", "0.12 means a player worth 12 percent more is taken even without a need."),
  count("limits", "maxQbOneQb", 1, 10, "Most quarterbacks with one quarterback spot", TAKES_NO_MORE),
  count("limits", "maxQbSuperflex", 1, 10, "Most quarterbacks in superflex", TAKES_NO_MORE),
  count("limits", "maxTe", 1, 10, "Most tight ends", TAKES_NO_MORE),
  rule("limits", "maxPositionShare", 0.2, 1, "Largest share of a roster at one position", "0.5 means no more than half the roster at one position."),
  count("limits", "maxRookiePicksInARow", 1, 10, "Most rookie picks in a row", "A computer team takes something else after this many."),
  count("limits", "rookiePickMaxOpenStarters", 0, 30, "Open starting spots allowed when taking a rookie pick", "With more empty starting spots than this, rookie picks wait."),
  count("limits", "lineupGraceRounds", 0, 10, "Extra rounds allowed to fill the starting lineup", "3 means a lineup of 9 spots is full by round 12."),
  count("limits", "kickerDefenseFinalRounds", 1, 10, "Last rounds where kickers and defenses are taken", "Kickers and defenses are only taken in this many final rounds."),
  rule("rules", "rules.firstRoundReach", 1, 30, "Rounds a first round pick may be ahead of his price", "2.5 means our rank or ADP has him in the first two and a half rounds."),
  count("rules", "rules.earlyRounds", 0, 50, "Rounds that count as early for hurt players", "Each mode has its own limit on hurt players in these rounds."),
  count("rules", "rules.stashFromRound", 1, 50, "Draft length before more hurt players are allowed", "Past this many rounds, the limit in each mode grows."),
  count("rules", "rules.stashEvery", 1, 50, "Extra rounds for one more hurt player", "5 means one more for each 5 rounds past the number above."),
  count("rules", "rules.deepRoster", 1, 60, "Roster size for one more tight end or superflex quarterback", "Counts players, not rookie picks."),
  count("rules", "rules.deepRosterTePremium", 1, 60, "The same for a tight end in tight end premium", "Tight ends score more there, so this is usually lower."),
  count("rules", "rules.veryDeepRoster", 1, 60, "Roster size for one more quarterback after that", "With one quarterback spot, this is where a third becomes normal."),
  count("rules", "rules.teamsForThirdQb", 2, 32, "Teams in the league before anyone holds a third quarterback", "Only with one quarterback spot."),
  count("rules", "rules.wideFloorFrom", 1, 60, "Roster size that must cover running back and receiver", "Smaller rosters are left alone."),
  count("rules", "rules.wideSpares", 0, 20, "Running backs and receivers kept past the starting and flex spots", "2 means two more than the lineup can start."),
  count("rules", "rules.lateSeasonWeek", 1, 30, "Week from which a short injury is over in time", "From this week, a short injury hardly counts. Above 18 means never during a season."),
  rule("odds", "topPickOdds.0", 0, 100, "Chance of the best option", "The three chances decide how often each of the top options is taken."),
  rule("odds", "topPickOdds.1", 0, 100, "Chance of the second option", "A higher number than the third option means it is taken more often."),
  rule("odds", "topPickOdds.2", 0, 100, "Chance of the third option", "Set the second and third to 0 to always take the best option."),
];

export const CPU_WEIGHT_RULES: readonly WeightRule[] = [...SHARED_WEIGHT_RULES, ...CPU_MODES.flatMap(modeRules)];

export interface CpuWeightsError {
  /** The rule's path, or null when the problem is not about one number. */
  path: string | null;
  /** Plain words, safe to show in admin. */
  message: string;
}

export type CpuWeightsResult =
  | { ok: true; weights: RoomCpuWeights }
  | { ok: false; errors: CpuWeightsError[] };

type Group = Record<string, unknown>;

function isGroup(value: unknown): value is Group {
  return typeof value === "object" && value !== null;
}

/** The number at a rule's path. A weight a mode leaves out is 0. */
export function readWeight(weights: Readonly<CpuWeights>, path: string): number {
  const value = path
    .split(".")
    .reduce<unknown>((at, key) => (isGroup(at) && Object.hasOwn(at, key) ? at[key] : undefined), weights);
  return typeof value === "number" ? value : 0;
}

/** A copy with one number changed. */
export function withWeight<T extends object>(weights: T, path: string, value: number): T {
  const next = structuredClone(weights);
  const keys = path.split(".");
  let at = next as Group;
  for (const key of keys.slice(0, -1)) at = (Object.hasOwn(at, key) ? at[key] : (at[key] = {})) as Group;
  at[keys[keys.length - 1]] = value;
  return next;
}

/** Plain words for a group that is not a group of numbers. */
function groupName(keys: readonly string[]): string {
  if (keys[0] === "rules") return "Draft length and season";
  if (keys[0] !== "modes") return "Chances of the top three options";
  const mode = CPU_MODES.find(({ slug }) => slug === keys[1]);
  return mode ? `${mode.label} numbers` : "Computer team modes";
}

/**
 * Check an override and lay it over the base. A number left out keeps the base
 * value, a key we do not know is ignored, and every problem is reported.
 */
export function validateCpuWeights(
  override: unknown,
  base: Readonly<CpuWeights> = DEFAULT_CPU_WEIGHTS,
): CpuWeightsResult {
  const weights = structuredClone(base) as CpuWeights;
  if (override === null || override === undefined) return { ok: true, weights };
  if (!isGroup(override) || Array.isArray(override)) {
    return { ok: false, errors: [{ path: null, message: "The computer drafter settings are not in the right form." }] };
  }

  const errors: CpuWeightsError[] = [];
  const badGroups = new Set<string>();
  /** The value at a path. Own keys only, so a stored "__proto__" is never followed. */
  const read = (keys: readonly string[]): unknown => {
    let at: unknown = override;
    for (let depth = 0; depth < keys.length; depth += 1) {
      if (!isGroup(at) || Array.isArray(at) !== (depth === 1 && keys[0] === "topPickOdds")) {
        const path = keys.slice(0, depth).join(".");
        const said = groupName(keys.slice(0, depth));
        if (!badGroups.has(said)) errors.push({ path, message: `${said} must be a group of numbers.` });
        badGroups.add(said);
        return undefined;
      }
      if (!Object.hasOwn(at, keys[depth])) return undefined;
      at = (at as Group)[keys[depth]];
      if (at === undefined) return undefined;
    }
    return at;
  };

  for (const { path, label, min, max, whole } of CPU_WEIGHT_RULES) {
    const keys = path.split(".");
    // A mode this draft kind does not offer has no numbers here.
    if (keys[0] === "modes" && !Object.hasOwn(weights.modes, keys[1])) continue;
    const value = read(keys);
    if (value === undefined) continue;
    if (typeof value !== "number" || !(value >= min && value <= max) || (whole && !Number.isInteger(value))) {
      errors.push({ path, message: `${label} must be a ${whole ? "whole number" : "number"} from ${min} to ${max}.` });
      continue;
    }
    if (value === readWeight(weights, path)) continue;
    let at = weights as unknown as Group;
    for (const key of keys.slice(0, -1)) at = at[key] as Group;
    at[keys[keys.length - 1]] = value;
  }
  if (errors.length === 0 && weights.topPickOdds.every((chance) => chance === 0)) {
    errors.push({ path: "topPickOdds", message: "At least one of the three chances must be above 0." });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, weights };
}

/**
 * The weights a room uses: the stored override over the base, or the base alone
 * when the stored row no longer checks out. Use validateCpuWeights to save.
 */
export function mergeCpuWeights(base: Readonly<CpuWeights>, stored: unknown): RoomCpuWeights {
  const result = validateCpuWeights(stored, base);
  return result.ok ? result.weights : (structuredClone(base) as CpuWeights);
}

/** The numbers rooms had before teams waited on quarterbacks and tight ends, for what they did not store. */
function beforePatience(base: Readonly<CpuWeights>): CpuWeights {
  const modes = Object.entries(base.modes).map(([slug, profile]) => [slug, { ...profile, patience: 0 }]);
  return {
    ...base,
    superflexQbNudge: 1.25,
    tePremiumTeNudge: 1.15,
    tePremiumStarShare: 1,
    topFallSpread: 0,
    modes: Object.fromEntries(modes) as CpuWeights["modes"],
  };
}

/**
 * The weights of a room that has started, from what it froze then (cpu_weights). A room frozen
 * before MD-T138 has no starLead, and drafts on as it began. Only a started room's object holds
 * takeoverMode, so an admin override, which holds changes alone, always gets today's defaults.
 */
export function frozenCpuWeights(base: Readonly<CpuWeights>, frozen: unknown): RoomCpuWeights {
  const isOld = isGroup(frozen) && Object.hasOwn(frozen, "takeoverMode") && !Object.hasOwn(frozen, "starLead");
  return mergeCpuWeights(isOld ? beforePatience(base) : base, frozen);
}
