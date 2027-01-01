/**
 * The shape of the mock draft settings row and the rules for every value in it.
 *
 * Owns the code defaults, the allowed ranges, reading a stored row (a bad or
 * missing field takes its default) and checking an admin change (a bad value is
 * refused in plain words). Pure and safe in the browser. The reads and writes
 * are in settings-store.ts.
 *
 * Blocked words are literal text, never patterns. Match them with includes, or
 * escape them first: an unescaped line such as "(a+)+$" in a RegExp can hang a
 * request.
 *
 * Fail safe: the feature is on only when the stored feature.enabled is the
 * boolean true.
 */

import {
  DEFAULT_INJURY_THRESHOLDS,
  type InjuryThresholds,
} from "@/lib/injury-history/levels";
import {
  CPU_WEIGHT_RULES,
  DEFAULT_CPU_WEIGHTS,
  readWeight,
  validateCpuWeights,
  withWeight,
  type RoomCpuWeights,
} from "./cpu-weights";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { lineupProblem } from "./settings";
import { MIN_ROUNDS } from "./types";

export interface MockDraftSettings {
  feature: { enabled: boolean };
  limits: { openRoomsPerMember: number; lobbyIdleHours: number };
  chat: {
    messagesPerMember: number;
    messagesPerRoom: number;
    windowSeconds: number;
    /** mock_draft_int_chat_closes_at in the database has the same default and range. */
    chatAfterFinishMinutes: number;
  };
  /** Only the computer pick numbers an admin changed. */
  cpuWeights: Record<string, unknown>;
  /** cpuWeights laid over the code defaults. Not stored. */
  weights: RoomCpuWeights;
  /** Null means the calendar decides. */
  rookieClassYear: number | null;
  injury: InjuryThresholds;
  retention: { chatDays: number; unusedRoomHours: number; pausedRoomHours: number };
  /** Lower case, no repeats. Literal text, never a pattern. */
  blockedWords: string[];
  /**
   * True when the stored list could not be read, so blockedWords is not the
   * admin's list. Chat must refuse messages then. Not stored.
   */
  blockedWordsUnreadable: boolean;
}

/** What may be saved: any section, any field. `cpuWeights` is the full set or part of it. */
export interface MockDraftSettingsPatch {
  feature?: Partial<MockDraftSettings["feature"]>;
  limits?: Partial<MockDraftSettings["limits"]>;
  chat?: Partial<MockDraftSettings["chat"]>;
  cpuWeights?: unknown;
  rookieClassYear?: number | null;
  injury?: Partial<InjuryThresholds>;
  retention?: Partial<MockDraftSettings["retention"]>;
  blockedWords?: string[];
}

export type NumberGroup = "limits" | "chat" | "injury" | "retention";

export interface NumberRule {
  group: NumberGroup;
  key: string;
  label: string;
  help: string;
  min: number;
  max: number;
  fallback: number;
}

const rule = (
  group: NumberGroup,
  key: string,
  fallback: number,
  min: number,
  max: number,
  label: string,
  help: string,
): NumberRule => ({ group, key, fallback, min, max, label, help });

export const NUMBER_RULES: readonly NumberRule[] = [
  rule("limits", "openRoomsPerMember", 3, 1, 20, "Open rooms per member", "How many rooms one member can have open at once."),
  rule("limits", "lobbyIdleHours", 24, 1, 720, "Close a waiting room after (hours)", "A room nobody has used in the lobby for this long is closed."),
  rule("retention", "pausedRoomHours", 72, 1, 720, "Close a paused room after (hours)", "A paused room nobody comes back to for this long is closed."),
  rule("retention", "unusedRoomHours", 24, 1, 720, "Remove a room with no picks after (hours)", "A room that never made a pick is removed this long after it was last used."),
  rule("chat", "messagesPerMember", 8, 1, 100, "Chat messages per member", "The most messages one member can send in the time below."),
  rule("chat", "messagesPerRoom", 40, 1, 1000, "Chat messages per room", "The most messages a whole room can send in the time below."),
  rule("chat", "windowSeconds", 30, 5, 3600, "Chat time window (seconds)", "The stretch of time the message limit counts over."),
  rule("chat", "chatAfterFinishMinutes", 30, 1, 1440, "Chat stays open after the draft (minutes)", "How long people can keep writing once a draft finishes. After that the chat can only be read."),
  rule("retention", "chatDays", 30, 1, 365, "Days chat is kept", "Chat lines are deleted this many days after a draft finishes."),
  rule("injury", "minGamesPerSeason", DEFAULT_INJURY_THRESHOLDS.minGamesPerSeason, 1, 18, "Missed games that count a season", "A season with fewer missed games than this is not counted as a season with missed time."),
  rule("injury", "repeatSeasons", DEFAULT_INJURY_THRESHOLDS.repeatSeasons, 1, 2, "Seasons for the repeat injuries flag", "How many of the last three seasons need missed time. All three is already high risk."),
  rule("injury", "highRiskGames", DEFAULT_INJURY_THRESHOLDS.highRiskGames, 1, 54, "Missed games for the high risk flag", "This many games or more missed in total, with missed time in at least two of the last three seasons. Missed time in all three counts whatever the total."),
];

/** Only years close to now have rookie pick values. */
export const ROOKIE_YEAR_MIN = new Date().getUTCFullYear() - 1;
export const ROOKIE_YEAR_MAX = ROOKIE_YEAR_MIN + 3;
export const ROOKIE_YEAR_MESSAGE = `Rookie class year must be empty or a year from ${ROOKIE_YEAR_MIN} to ${ROOKIE_YEAR_MAX}.`;
export const BLOCKED_WORD_MAX_LENGTH = 60;
export const BLOCKED_WORDS_MAX = 1000;

export interface SettingsError {
  /** Such as "limits.openRoomsPerMember" or "cpuWeights.maxTe". */
  path: string;
  message: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Lower case, hidden characters out, control characters to spaces, spaces collapsed, repeats and blanks dropped. */
export function cleanBlockedWords(words: readonly string[]): string[] {
  const out = new Set<string>();
  for (const word of words) {
    // Hidden characters go first, or removing one could leave a double space.
    const clean = word
      .replace(/\p{Cf}/gu, "")
      .replace(/\p{Cc}/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (clean) out.add(clean);
  }
  return [...out];
}

/** The part of a full set of weights that differs from the code defaults. */
export function changedCpuWeights(weights: RoomCpuWeights): Record<string, unknown> {
  let out: Record<string, unknown> = {};
  for (const { path } of CPU_WEIGHT_RULES) {
    const value = readWeight(weights, path);
    if (value === readWeight(DEFAULT_CPU_WEIGHTS, path)) continue;
    // A list is kept whole.
    if (path.startsWith("topPickOdds.")) out.topPickOdds = [...weights.topPickOdds];
    else out = withWeight(out, path, value);
  }
  return out;
}

export function defaultMockDraftSettings(): MockDraftSettings {
  const numbers = { limits: {}, chat: {}, injury: {}, retention: {} } as Record<
    NumberGroup,
    Record<string, number>
  >;
  for (const r of NUMBER_RULES) numbers[r.group][r.key] = r.fallback;
  return {
    ...(numbers as unknown as Pick<MockDraftSettings, NumberGroup>),
    feature: { enabled: false },
    cpuWeights: {},
    weights: structuredClone(DEFAULT_CPU_WEIGHTS) as RoomCpuWeights,
    rookieClassYear: null,
    blockedWords: [],
    blockedWordsUnreadable: false,
  };
}

/**
 * Read a stored row. `invalid` says something stored could not be used; a field
 * that is only missing is not a fault.
 */
export function parseMockDraftSettings(stored: unknown): {
  settings: MockDraftSettings;
  invalid: boolean;
} {
  const settings = defaultMockDraftSettings();
  const source = record(stored);
  if (!source) {
    const invalid = stored !== null && stored !== undefined;
    settings.blockedWordsUnreadable = invalid;
    return { settings, invalid };
  }
  let invalid = false;

  const enabled = record(source.feature)?.enabled;
  if (typeof enabled === "boolean") settings.feature.enabled = enabled;
  else invalid = true;

  for (const { group, key, min, max } of NUMBER_RULES) {
    if (source[group] === undefined) continue;
    const values = record(source[group]);
    if (values && values[key] === undefined) continue;
    const value = values?.[key];
    if (inRange(value, min, max)) (settings[group] as unknown as Record<string, number>)[key] = value;
    else invalid = true;
  }

  if (source.cpuWeights !== undefined) {
    const result = validateCpuWeights(source.cpuWeights);
    if (result.ok) {
      settings.weights = result.weights;
      settings.cpuWeights = changedCpuWeights(result.weights);
    } else invalid = true;
  }

  const year = source.rookieClassYear;
  if (inRange(year, ROOKIE_YEAR_MIN, ROOKIE_YEAR_MAX)) settings.rookieClassYear = year;
  else if (year !== undefined && year !== null) invalid = true;

  const words = source.blockedWords;
  if (Array.isArray(words)) {
    const usable = words.filter((word): word is string => typeof word === "string");
    if (usable.length !== words.length) invalid = true;
    settings.blockedWords = cleanBlockedWords(usable);
  } else if (words !== undefined) {
    invalid = true;
    settings.blockedWordsUnreadable = true;
  }

  return { settings, invalid };
}

/**
 * Why these weights would stop members setting up a draft with the standard
 * lineup, or null. The shortest draft is the one a low limit breaks first.
 */
function standardLineupProblem(weights: RoomCpuWeights): string | null {
  for (const isSuperflex of [false, true]) {
    const lineup = dynastyDefaultLineup({ isSuperflex });
    const problem = lineupProblem(lineup, MIN_ROUNDS, isSuperflex, weights);
    if (problem) return problem;
  }
  return null;
}

/** Check a change and lay it over the current settings. Every problem is reported. */
export function applyMockDraftPatch(
  current: MockDraftSettings,
  patch: unknown,
): { ok: true; settings: MockDraftSettings } | { ok: false; errors: SettingsError[] } {
  const source = record(patch);
  if (!source) return { ok: false, errors: [{ path: "", message: "The settings are not in the right form." }] };
  const next = structuredClone(current);
  const errors: SettingsError[] = [];

  if (source.feature !== undefined) {
    const enabled = record(source.feature)?.enabled;
    if (typeof enabled === "boolean") next.feature.enabled = enabled;
    else errors.push({ path: "feature.enabled", message: "Mock drafts must be either on or off." });
  }

  for (const { group, key, label, min, max } of NUMBER_RULES) {
    if (source[group] === undefined) continue;
    const values = record(source[group]);
    if (values && values[key] === undefined) continue;
    const value = values?.[key];
    if (inRange(value, min, max)) (next[group] as unknown as Record<string, number>)[key] = value;
    else errors.push({ path: `${group}.${key}`, message: `${label} must be a whole number from ${min} to ${max}.` });
  }

  // Two counted seasons hold at least twice the season minimum, so a total that
  // low would make every such player high risk and leave no repeat injuries flag.
  const floor = 2 * next.injury.minGamesPerSeason;
  if (source.injury !== undefined && next.injury.repeatSeasons === 2 && next.injury.highRiskGames <= floor) {
    errors.push({
      path: "injury.highRiskGames",
      message: `Missed games for the high risk flag must be more than ${floor}. Any lower and no player could get the repeat injuries flag.`,
    });
  }

  if (source.cpuWeights !== undefined) {
    const result = validateCpuWeights(source.cpuWeights);
    if (result.ok) {
      next.weights = result.weights;
      next.cpuWeights = changedCpuWeights(result.weights);
      if (standardLineupProblem(result.weights)) {
        errors.push({
          path: "cpuWeights.maxPositionShare",
          message: `These limits are too low. Members could not set up a draft of ${MIN_ROUNDS} rounds with the standard lineup. Use a larger share of a roster at one position.`,
        });
      }
    } else {
      for (const e of result.errors) {
        errors.push({ path: e.path ? `cpuWeights.${e.path}` : "cpuWeights", message: e.message });
      }
    }
  }

  if (source.rookieClassYear !== undefined) {
    const year = source.rookieClassYear;
    if (year === null || inRange(year, ROOKIE_YEAR_MIN, ROOKIE_YEAR_MAX)) next.rookieClassYear = year;
    else {
      errors.push({ path: "rookieClassYear", message: ROOKIE_YEAR_MESSAGE });
    }
  }

  if (source.blockedWords !== undefined) {
    const words = source.blockedWords;
    if (!Array.isArray(words) || !words.every((word): word is string => typeof word === "string")) {
      errors.push({ path: "blockedWords", message: "Blocked words must be a list of words." });
    } else {
      const clean = cleanBlockedWords(words);
      if (clean.length > BLOCKED_WORDS_MAX) {
        errors.push({ path: "blockedWords", message: `Blocked words can hold ${BLOCKED_WORDS_MAX} lines at most.` });
      } else if (clean.some((word) => word.length > BLOCKED_WORD_MAX_LENGTH)) {
        errors.push({
          path: "blockedWords",
          message: `Each blocked word or phrase can be ${BLOCKED_WORD_MAX_LENGTH} characters at most.`,
        });
      } else {
        next.blockedWords = clean;
        next.blockedWordsUnreadable = false;
      }
    }
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, settings: next };
}
