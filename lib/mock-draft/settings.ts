/**
 * Checking mock draft room settings (plan section 6).
 *
 * Owns turning untrusted input into RoomSettings, the default room name, and the
 * rule that every lineup must be one a computer team can fill. Defaults and
 * limits come from the draft kind, so nothing here knows about dynasty. Pure and
 * safe in the browser.
 */

import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { cleanPublicName } from "@/lib/public-name";
import { positionNounMap } from "@/lib/site";
import { startsTwoQuarterbacks } from "./starter-need";
import {
  CPU_SPEED_OPTIONS,
  DRAFT_ORDER_TYPES,
  LINEUP_SLOT_KEYS,
  LINEUP_SLOT_LIMITS,
  LIVE_SETTING_KEYS,
  MAX_ROUNDS,
  MIN_ROUNDS,
  PICK_TIMER_OPTIONS,
  ROOKIE_ROUND_OPTIONS,
  ROOM_NAME_MAX_LENGTH,
  ROOM_NAME_MIN_LENGTH,
  ROUND_OPTIONS,
  SEAT_ORDER_OPTIONS,
  starterCount,
  TEAM_COUNT_OPTIONS,
  WATCH_OPTIONS,
  type CpuWeights,
  type DraftKind,
  type FormatChoice,
  type LineupSlotKey,
  type LineupSlots,
  type LiveSettings,
  type RoomSettings,
} from "./types";

export type RoomSettingsField = keyof RoomSettings;

export interface RoomSettingsError {
  /** Null when the problem is not about one setting. */
  field: RoomSettingsField | null;
  /** Plain words, safe to show the member. */
  message: string;
}

export type RoomSettingsResult =
  | { ok: true; settings: RoomSettings }
  | { ok: false; errors: RoomSettingsError[] };

export type LiveSettingsResult =
  | { ok: true; changes: Partial<LiveSettings> }
  | { ok: false; errors: RoomSettingsError[] };

export interface ValidateRoomSettingsOptions {
  /** The kind the input names (getKind), with any admin weights applied. */
  kind: Pick<DraftKind, "slug" | "defaults" | "defaultLineup" | "supportsRookiePicks" | "cpuProfile">;
  /** The formats this kind offers. The room's format must be one of them. */
  formats: readonly FormatChoice[];
  /** Member name, used for the default room name. */
  memberName: string;
}

const SLOT_NAMES: Record<LineupSlotKey, string> = {
  ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { short: ["DEF"] }),
  FLEX: "flex",
  SUPER_FLEX: "superflex",
};

const LIVE_RULES = {
  pickTimerSeconds: { allowed: PICK_TIMER_OPTIONS, message: "Pick a timer from the list." },
  cpuAutopick: { allowed: [true, false], message: "Computer picking must be on or off." },
  cpuPickSpeedSeconds: { allowed: CPU_SPEED_OPTIONS, message: "Pick a computer speed from the list." },
} as const;

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Characters as Postgres char_length counts them. */
function lengthOf(text: string): number {
  return [...text].length;
}

/** A name and what follows it, with the name cut so that both fit in a room name. */
export function fitRoomName(publicName: string, suffix: string): string {
  const room = ROOM_NAME_MAX_LENGTH - suffix.length;
  let name = "";
  for (const { segment } of graphemes.segment(cleanPublicName(publicName))) {
    if (lengthOf(name + segment) > room) break;
    name += segment;
  }
  name = name.trim();
  return name ? `${name}${suffix}` : "Mock draft";
}

/** "{name}'s mock draft", kept inside the length limit. */
export function defaultRoomName(memberName: string): string {
  return fitRoomName(memberName, "'s mock draft");
}

/**
 * The most players a computer team may take at a position over the whole draft
 * (plan 9.3 item 9). The computer drafter must use this same number, because
 * lineups are accepted on the strength of it. The admin's quarterback and tight end
 * maximums are for a lineup that starts two quarterbacks or one, and one tight end.
 * Each starting spot past that adds one.
 */
export function maxAtPosition(
  position: DraftPosition,
  rounds: number,
  isSuperflex: boolean,
  weights: CpuWeights,
  lineup: LineupSlots,
): number {
  const share = Math.floor(rounds * weights.maxPositionShare);
  const more = (spots: number, usual: number) => Math.max(0, spots - usual);
  if (position === "QB") {
    return startsTwoQuarterbacks(isSuperflex, lineup)
      ? Math.min(share, weights.maxQbSuperflex + more(lineup.QB + lineup.SUPER_FLEX, 2))
      : Math.min(share, weights.maxQbOneQb);
  }
  if (position === "TE") return Math.min(share, weights.maxTe + more(lineup.TE, 1));
  return share;
}

/** Why a computer team could not fill the lineup, in plain words, or null. */
export function lineupProblem(
  lineup: LineupSlots,
  rounds: number,
  isSuperflex: boolean,
  weights: CpuWeights,
): string | null {
  if (starterCount(lineup) === 0) return "The starting lineup needs at least one spot.";
  if (starterCount(lineup) > rounds) {
    return "The starting lineup cannot have more spots than there are rounds.";
  }
  if (lineup.K + lineup.DEF > weights.kickerDefenseFinalRounds) {
    return "Computer teams cannot fill this many kicker and defense spots. Use fewer.";
  }
  const spare = { QB: 0, RB: 0, WR: 0, TE: 0 };
  for (const position of ["QB", "RB", "WR", "TE"] as const) {
    const max = maxAtPosition(position, rounds, isSuperflex, weights, lineup);
    spare[position] = max - lineup[position];
    if (spare[position] < 0) {
      const fix = max === Math.floor(rounds * weights.maxPositionShare) ? " or add rounds" : "";
      const name = SLOT_NAMES[position];
      return `Computer teams take at most ${max} ${name}${max === 1 ? "" : "s"} in ${rounds} rounds. Use fewer ${name} spots${fix}.`;
    }
  }
  const spareForFlex = spare.RB + spare.WR + spare.TE;
  if (lineup.FLEX > spareForFlex || lineup.FLEX + lineup.SUPER_FLEX > spareForFlex + spare.QB) {
    return "Computer teams cannot fill this many flex and superflex spots. Use fewer.";
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T>(allowed: readonly T[], value: unknown): value is T {
  return (allowed as readonly unknown[]).includes(value);
}

/** The lineup, or a message naming every spot that is missing or out of range. */
function readLineup(value: unknown): LineupSlots | string {
  const source = isRecord(value) ? value : {};
  const lineup: LineupSlots = { QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
  const bad: string[] = [];
  for (const key of LINEUP_SLOT_KEYS) {
    const count = source[key];
    const { min, max } = LINEUP_SLOT_LIMITS[key];
    if (typeof count === "number" && Number.isInteger(count) && count >= min && count <= max) {
      lineup[key] = count;
    } else {
      bad.push(`${SLOT_NAMES[key]} ${min} to ${max}`);
    }
  }
  return bad.length > 0 ? `These lineup spots need a whole number in range: ${bad.join(", ")}.` : lineup;
}

/**
 * Check the settings for a new room. A setting left out (undefined) takes the
 * kind's default; one that is present must be valid. Every problem is reported.
 */
export function validateRoomSettings(input: unknown, options: ValidateRoomSettingsOptions): RoomSettingsResult {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: null, message: "Room settings are missing." }] };
  }
  const raw = input;
  const { kind, formats } = options;
  const d = kind.defaults;
  const errors: RoomSettingsError[] = [];
  const fail = (field: RoomSettingsField, message: string) => errors.push({ field, message });

  function oneOf<T>(field: RoomSettingsField, allowed: readonly T[], fallback: T, message: string): T {
    const value = raw[field];
    if (value === undefined) return fallback;
    if (isOneOf(allowed, value)) return value;
    fail(field, message);
    return fallback;
  }

  let roomName = defaultRoomName(options.memberName);
  if (raw.roomName !== undefined) {
    roomName = typeof raw.roomName === "string" ? cleanPublicName(raw.roomName) : "";
    if (lengthOf(roomName) < ROOM_NAME_MIN_LENGTH || lengthOf(roomName) > ROOM_NAME_MAX_LENGTH) {
      fail("roomName", `Room name must be ${ROOM_NAME_MIN_LENGTH} to ${ROOM_NAME_MAX_LENGTH} characters.`);
    }
  }

  oneOf("draftKind", [kind.slug], kind.slug, "Pick a draft type.");

  const wantedFormat = raw.formatSlug === undefined ? d.formatSlug : raw.formatSlug;
  const format = formats.find((f) => f.slug === wantedFormat);
  if (!format) fail("formatSlug", "Pick a format from the list.");

  const teams = oneOf("teams", TEAM_COUNT_OPTIONS, d.teams, "Teams must be 10, 12, 14 or 16.");
  const roundsOk = raw.rounds === undefined || isOneOf(ROUND_OPTIONS, raw.rounds);
  const rounds = oneOf(
    "rounds",
    ROUND_OPTIONS,
    d.rounds,
    `Rounds must be a whole number from ${MIN_ROUNDS} to ${MAX_ROUNDS}.`,
  );

  const lineup =
    raw.lineup === undefined ? (format ? kind.defaultLineup(format) : null) : readLineup(raw.lineup);
  if (typeof lineup === "string") {
    fail("lineup", lineup);
  } else if (lineup && format && roundsOk) {
    const problem = lineupProblem(lineup, rounds, format.isSuperflex, kind.cpuProfile);
    if (problem) fail("lineup", problem);
  }

  const draftOrder = oneOf("draftOrder", DRAFT_ORDER_TYPES, d.draftOrder, "Pick a draft order.");
  const seatOrder = oneOf(
    "seatOrder",
    SEAT_ORDER_OPTIONS,
    d.seatOrder,
    "Seat order must be random or set by hand.",
  );
  const { pickTimerSeconds: timer, cpuAutopick: auto, cpuPickSpeedSeconds: speed } = LIVE_RULES;
  const pickTimerSeconds = oneOf("pickTimerSeconds", timer.allowed, d.pickTimerSeconds, timer.message);
  const cpuAutopick = oneOf<boolean>("cpuAutopick", auto.allowed, d.cpuAutopick, auto.message);
  const cpuPickSpeedSeconds = oneOf("cpuPickSpeedSeconds", speed.allowed, d.cpuPickSpeedSeconds, speed.message);
  const rookiePicks = oneOf("rookiePicks", [true, false], d.rookiePicks, "Rookie picks must be on or off.");
  if (rookiePicks && !kind.supportsRookiePicks) {
    fail("rookiePicks", "This draft type does not have rookie picks.");
  }
  const rookieRounds = oneOf(
    "rookieRounds",
    ROOKIE_ROUND_OPTIONS,
    d.rookieRounds,
    "Rookie pick rounds must be 1 to 4.",
  );
  const watch = oneOf("watch", WATCH_OPTIONS, d.watch, "Pick who can watch.");
  const chat = oneOf("chat", [true, false], d.chat, "Chat must be on or off.");

  if (errors.length > 0 || !format || !lineup || typeof lineup === "string") return { ok: false, errors };
  return {
    ok: true,
    settings: {
      roomName,
      draftKind: kind.slug,
      formatSlug: format.slug,
      teams,
      rounds,
      lineup,
      draftOrder,
      seatOrder,
      pickTimerSeconds,
      cpuAutopick,
      cpuPickSpeedSeconds,
      rookiePicks,
      rookieRounds,
      watch,
      chat,
    },
  };
}

/**
 * Check a change to a room that has started. Only the settings that were sent
 * come back, so the caller merges them over the room's own. Any other room
 * setting is refused.
 */
export function validateLiveSettings(input: unknown): LiveSettingsResult {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: null, message: "Room settings are missing." }] };
  }
  const errors: RoomSettingsError[] = [];
  const changes: Partial<LiveSettings> = {};

  function read<K extends keyof LiveSettings>(field: K, allowed: readonly LiveSettings[K][], message: string) {
    const value = (input as Record<string, unknown>)[field];
    if (value === undefined) return;
    if (isOneOf(allowed, value)) changes[field] = value;
    else errors.push({ field, message });
  }

  read("pickTimerSeconds", LIVE_RULES.pickTimerSeconds.allowed, LIVE_RULES.pickTimerSeconds.message);
  read("cpuAutopick", LIVE_RULES.cpuAutopick.allowed, LIVE_RULES.cpuAutopick.message);
  read("cpuPickSpeedSeconds", LIVE_RULES.cpuPickSpeedSeconds.allowed, LIVE_RULES.cpuPickSpeedSeconds.message);

  const live: readonly string[] = LIVE_SETTING_KEYS;
  if (Object.keys(input).some((key) => !live.includes(key) && input[key] !== undefined)) {
    errors.push({
      field: null,
      message: "Only the timer, computer picking and computer speed can change after the draft starts.",
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  if (Object.keys(changes).length === 0) {
    return { ok: false, errors: [{ field: null, message: "Nothing to change." }] };
  }
  return { ok: true, changes };
}
