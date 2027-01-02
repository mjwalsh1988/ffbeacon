/**
 * Owns "Mock This League": the setup page address that names a league, the path
 * sign in returns to, and turning a league into mock draft settings. Settings
 * only: never a manager, a team name or a draft slot. Pure. The league itself is
 * read in server/league-setup.ts.
 *
 * ROUNDS are the starting spots plus the bench. Taxi and injured reserve are not
 * counted, because they are not filled in a startup, and a note says so when the
 * league has any. A starting spot the mock does not have (a defensive player)
 * takes its round with it, since nobody here could be drafted for it.
 *
 * Nothing is changed silently: every setting that is not the league's own comes
 * with a sentence in `notes`. A note is one of three kinds. "different" is a
 * setting that is known not to match. "check" is one we could not read, so we do
 * not call it different. "about" explains a setting that does match, and is
 * never counted.
 */

import type { SleeperLeague } from "@/lib/sleeper";
import {
  deriveLeagueFormat,
  isExactFormatMatch,
  pickClosestSupportedFormat,
  type DerivedFormat,
  type FormatCandidate,
} from "@/lib/sleeper-to-format";
import { cleanPublicName } from "@/lib/public-name";
import { positionNounMap } from "@/lib/site";
import { plainFormatName, scoringWords, shortFormatName } from "./format-words";
import { runAgainReturnPath } from "./run-again";
import { fitRoomName, lineupProblem } from "./settings";
import {
  LINEUP_SLOT_KEYS,
  LINEUP_SLOT_LIMITS,
  MAX_ROUNDS,
  MIN_ROUNDS,
  starterCount,
  TEAM_COUNT_OPTIONS,
  type DraftKind,
  type FormatChoice,
  type LineupSlotKey,
  type LineupSlots,
  type TeamCount,
} from "./types";

export type LeagueSetupField = "formatSlug" | "teams" | "rounds" | "lineup";

/** See the file header. */
export type LeagueSetupNoteKind = "different" | "check" | "about";

/** One sentence about a filled in setting, in plain words. */
export interface LeagueSetupNote {
  field: LeagueSetupField;
  kind: LeagueSetupNoteKind;
  text: string;
}

export interface LeagueSetup {
  leagueName: string;
  /** Left out when the league's name has nothing readable in it. */
  roomName?: string;
  formatSlug: string;
  teams: TeamCount;
  rounds: number;
  lineup: LineupSlots;
  notes: LeagueSetupNote[];
}

/** The stored league facts the settings come from. All of it is Sleeper's, so none is trusted. */
export interface LeagueFacts {
  name: string;
  totalRosters: unknown;
  rosterPositions: unknown;
  scoringSettings: unknown;
  settings: unknown;
}

/** Why a league was not used. */
export type LeagueProblem =
  | { code: "failed"; leagueId: string }
  | { code: "not_found" }
  | { code: "not_dynasty"; leagueName: string };

export function isLeagueId(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,32}$/.test(value);
}

export function mockLeagueHref(sleeperLeagueId: string): string {
  return `/mock-draft/new?league=${encodeURIComponent(sleeperLeagueId)}`;
}

/** The setup address for the sign in return path. A finished room comes before a league. */
export function setupReturnPath(query: Readonly<Record<string, string | string[] | undefined>>): string {
  return query.from === undefined && isLeagueId(query.league)
    ? mockLeagueHref(query.league)
    : runAgainReturnPath(query);
}

/** Said once on arrival. */
export function leagueSetupLine(leagueName: string, notes: readonly LeagueSetupNote[]): string {
  const fields = (kind: LeagueSetupNoteKind) =>
    new Set(notes.filter((note) => note.kind === kind).map((note) => note.field));
  const different = fields("different");
  const check = [...fields("check")].filter((field) => !different.has(field)).length;
  const lines = [`Some of your settings were filled in from ${leagueName}.`];
  if (different.size > 0) {
    lines.push(`${different.size === 1 ? "One setting is" : `${different.size} settings are`} different from your league.`);
  }
  if (check > 0) lines.push(check === 1 ? "One setting needs a look." : `${check} settings need a look.`);
  return lines.join(" ");
}

/**
 * The league's spots for a format with another quarterback rule. Only the
 * quarterback spots move, so every other spot stays the league's own.
 */
export function lineupForFormat(lineup: LineupSlots, isSuperflex: boolean): LineupSlots {
  const quarterbacks = lineup.QB + lineup.SUPER_FLEX;
  if (isSuperflex) return quarterbacks > 1 ? lineup : { ...lineup, SUPER_FLEX: lineup.SUPER_FLEX + 1 };
  return quarterbacks > 1 || lineup.SUPER_FLEX > 0 ? { ...lineup, QB: 1, SUPER_FLEX: 0 } : lineup;
}

/** Which spots a new format changed, or null when it changed none. */
export function lineupChangeLine(from: LineupSlots, to: LineupSlots): string | null {
  const moved = (by: 1 | -1) =>
    LINEUP_SLOT_KEYS.filter((key) => (to[key] - from[key]) * by > 0).map((key) =>
      plural(Math.abs(to[key] - from[key]), `${SPOT_NAMES[key]} spot`),
    );
  const added = moved(1);
  const removed = moved(-1);
  const parts = [
    ...(added.length > 0 ? [`${added.join(" and ")} added`] : []),
    ...(removed.length > 0 ? [`${removed.join(" and ")} removed`] : []),
  ];
  if (parts.length === 0) return null;
  return `The starting lineup changed to fit this format: ${parts.join(", ")}. The other spots are the same.`;
}

const RESERVE_SPOTS = new Set(["IR", "TAXI", "RES", "COV"]);
const DEFENDER_SPOTS = new Set(["DL", "DE", "DT", "LB", "DB", "CB", "S", "IDP_FLEX"]);
const TWO_POSITION_FLEX = new Set(["WRRB_FLEX", "REC_FLEX", "WR_TE"]);
const SAME_SPOT: Record<string, LineupSlotKey> = { DST: "DEF", WRRB_WRT: "FLEX", Q_FLEX: "SUPER_FLEX" };

/** A spot in words. Positions come from the site's one noun map (lib/site.ts). */
const SPOT_NAMES: Record<LineupSlotKey, string> = {
  ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const),
  FLEX: "flex",
  SUPER_FLEX: "superflex",
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readTeams(total: unknown, usual: TeamCount, notes: LeagueSetupNote[]): TeamCount {
  const say = (text: string, kind: LeagueSetupNoteKind = "different") => notes.push({ field: "teams", kind, text });
  const count = typeof total === "number" && Number.isInteger(total) && total > 0 ? total : null;
  if (count === null) {
    say("We could not tell how many teams your league has, so check the number.", "check");
    return usual;
  }
  // Halfway between two sizes takes the larger one.
  const teams = TEAM_COUNT_OPTIONS.reduce((best, next) =>
    Math.abs(next - count) <= Math.abs(best - count) ? next : best,
  );
  if (teams === count) return teams;
  const has = `Your league has ${plural(count, "team")}.`;
  const most = Math.max(...TEAM_COUNT_OPTIONS);
  const fewest = Math.min(...TEAM_COUNT_OPTIONS);
  if (count > most) say(`${has} Mock drafts go up to ${most}, so this one has ${most}.`);
  else if (count < fewest) say(`${has} Mock drafts start at ${fewest}, so this one has ${fewest}.`);
  else say(`${has} The closest size here is ${teams}.`);
  return teams;
}

interface RosterRead {
  lineup: LineupSlots;
  rounds: number;
  notes: LeagueSetupNote[];
  /** About spots this lineup fitted in. Not true once the usual lineup is used. */
  fitted: LeagueSetupNote[];
}

const readSpots = (positions: unknown): string[] =>
  Array.isArray(positions)
    ? positions.filter((spot): spot is string => typeof spot === "string" && spot !== "").map((spot) => spot.toUpperCase())
    : [];

/** The taxi and injured reserve sentence, or null when the league has neither. */
function reserveNote(league: LeagueFacts): LeagueSetupNote | null {
  const spots = readSpots(league.rosterPositions);
  const settings = isRecord(league.settings) ? league.settings : {};
  // Sleeper keeps these counts in the league settings, and some leagues list the spots too.
  const count = (key: string, names: readonly string[]) => {
    const stored = Number(settings[key] ?? 0);
    const listed = spots.filter((spot) => names.includes(spot)).length;
    return Math.max(Number.isInteger(stored) ? stored : 0, listed);
  };
  const taxi = count("taxi_slots", ["TAXI"]);
  const reserve = count("reserve_slots", ["IR", "RES", "COV"]);
  const has = [
    ...(taxi > 0 ? [plural(taxi, "taxi spot")] : []),
    ...(reserve > 0 ? [plural(reserve, "injured reserve spot")] : []),
  ];
  if (has.length === 0) return null;
  return {
    field: "rounds",
    kind: "about",
    text: `Your league's ${has.join(" and ")} ${taxi + reserve === 1 ? "is" : "are"} left out of the rounds.`,
  };
}

/** Null when the league has no starting spot a mock draft has. */
function readRoster(positions: unknown): RosterRead | null {
  const spots = readSpots(positions).filter((spot) => !RESERVE_SPOTS.has(spot));
  const lineup: LineupSlots = { QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
  let counted = 0;
  let defenders = 0;
  let unknown = 0;
  let narrow = 0;
  for (const spot of spots) {
    const same = SAME_SPOT[spot] ?? LINEUP_SLOT_KEYS.find((key) => key === spot);
    if (DEFENDER_SPOTS.has(spot)) defenders += 1;
    else if (TWO_POSITION_FLEX.has(spot)) {
      narrow += 1;
      counted += 1;
      lineup.FLEX += 1;
    } else if (same) {
      counted += 1;
      lineup[same] += 1;
    } else if (spot === "BN") counted += 1;
    else unknown += 1;
  }
  if (starterCount(lineup) === 0) return null;

  const notes: LeagueSetupNote[] = [];
  const fitted: LeagueSetupNote[] = [];
  const say = (field: LeagueSetupField, text: string) => notes.push({ field, kind: "different", text });
  const sayFitted = (text: string) => fitted.push({ field: "lineup", kind: "different", text });
  if (narrow > 0) {
    sayFitted(
      `Your league has ${plural(narrow, "flex spot")} for two positions only. Here ${
        narrow === 1 ? "it takes" : "they take"
      } a running back, wide receiver or tight end.`,
    );
  }
  for (const key of LINEUP_SLOT_KEYS) {
    const { max } = LINEUP_SLOT_LIMITS[key];
    if (lineup[key] <= max) continue;
    // The spot is still on the roster, so its round stays.
    sayFitted(`Your league has ${lineup[key]} ${SPOT_NAMES[key]} spots. Mock drafts allow up to ${max}, so this one has ${max}.`);
    lineup[key] = max;
  }
  if (defenders > 0) {
    say(
      "lineup",
      `Your league starts ${plural(defenders, "defensive player")}. Mock drafts do not have them, so ${
        defenders === 1 ? "that spot and its round are" : "those spots and their rounds are"
      } left out.`,
    );
  }
  if (unknown > 0) {
    say(
      "lineup",
      `Your league has ${plural(unknown, "starting spot")} that mock drafts do not have, so ${
        unknown === 1 ? "it and its round are" : "they and their rounds are"
      } left out.`,
    );
  }
  const rounds = Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, counted));
  if (rounds !== counted) {
    const has = `${defenders + unknown > 0 ? "Without the spots left out, your league" : "Your league"} has ${plural(counted, "roster spot")}.`;
    say(
      "rounds",
      counted > MAX_ROUNDS
        ? `${has} Mock drafts go up to ${MAX_ROUNDS} rounds, so this one has ${MAX_ROUNDS}.`
        : `${has} Mock drafts have at least ${MIN_ROUNDS} rounds, so this one has ${MIN_ROUNDS}.`,
    );
  }
  return { lineup, rounds, notes, fitted };
}

const toCandidate = (format: FormatChoice, order: number): FormatCandidate => ({
  slug: format.slug,
  display: format.displayName,
  league_type: "dynasty",
  scoring_type: format.scoringType,
  is_superflex: format.isSuperflex,
  is_tep: format.isTePremium,
  display_order: order,
});

/** A stored scoring number, without the long tail some of them have. */
const scoringNumber = (value: unknown): number => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : 0;
};

const isUsualCatch = (perCatch: number) => [0, 0.5, 1].includes(perCatch);

/**
 * The league's own format in the words the form uses. An unusual catch score is
 * its real number, and unknown quarterbacks are left out.
 */
function leagueFormatName(derived: DerivedFormat, perCatch: number, quarterbacksKnown: boolean): string {
  const short = quarterbacksKnown
    ? shortFormatName({ isSuperflex: derived.is_superflex, isTePremium: derived.is_tep })
    : derived.is_tep && "TE premium";
  const scoring = isUsualCatch(perCatch) ? scoringWords(derived.scoring_type) : `${perCatch} points per catch`;
  return [derived.is_best_ball && "Best ball", short, scoring].filter(Boolean).join(", ");
}

const extraPoints = (bonus: number) => `${bonus} extra ${bonus === 1 ? "point" : "points"} per catch`;

/** What the values assume about tight ends, when the league's bonus is another one. */
function tightEndText(bonus: number, built: number): string | null {
  if (bonus <= 0 || bonus === built) return null;
  const gap = Math.abs(bonus - built);
  const worth = `worth ${gap <= 0.5 ? "a little " : ""}${bonus > built ? "more" : "less"} there`;
  return built > 0
    ? `Tight ends here are valued for ${extraPoints(built)}. Your league gives ${bonus}, so they are ${worth}.`
    : `The values here have no tight end bonus. Your league gives ${extraPoints(bonus)}, so tight ends are ${worth}.`;
}

function readFormat(
  league: LeagueFacts,
  formats: readonly FormatChoice[],
  resolvedSlug: string | null,
  quarterbacksKnown: boolean,
  notes: LeagueSetupNote[],
): FormatChoice | null {
  const say = (kind: LeagueSetupNoteKind, text: string) => notes.push({ field: "formatSlug", kind, text });
  const scoring = isRecord(league.scoringSettings) ? league.scoringSettings : {};
  const scoringKnown = Object.keys(scoring).length > 0;
  const derived = deriveLeagueFormat({
    settings: isRecord(league.settings) ? league.settings : {},
    scoring_settings: scoring,
    roster_positions: Array.isArray(league.rosterPositions) ? league.rosterPositions : [],
  } as unknown as SleeperLeague);
  const candidates = formats.map(toCandidate);
  // The league's own format first. A mock draft does not offer best ball.
  const slug =
    candidates.find((candidate) => candidate.slug === resolvedSlug)?.slug ??
    pickClosestSupportedFormat(derived, candidates)?.slug;
  const index = formats.findIndex((format) => format.slug === slug);
  const format = formats[index];
  if (!format) return null;
  // One quarterback or two moves values more than anything else, so a guess is named.
  if (!quarterbacksKnown) {
    say(
      "check",
      `We could not tell how many quarterbacks your league starts, so this format is for ${
        format.isSuperflex ? "two" : "one"
      }. Check the format.`,
    );
  }
  if (!scoringKnown) {
    say("check", "We could not tell how your league scores, so check the format.");
    return format;
  }
  const perCatch = scoringNumber(scoring.rec);
  const matches = isExactFormatMatch(derived, candidates[index]!) && isUsualCatch(perCatch);
  if (!matches) {
    const own = leagueFormatName(derived, perCatch, quarterbacksKnown);
    say("different", `Your league is ${own}. The closest format here is ${plainFormatName(format, formats)}.`);
  }
  // Sleeper stores the bonus under either name (see deriveLeagueFormat).
  const bonus = Math.max(scoringNumber(scoring.bonus_rec_te), scoringNumber(scoring.rec_te));
  const tightEnds = tightEndText(bonus, Number(format.tePremiumBonus));
  if (tightEnds) say("about", tightEnds);
  return format;
}

export interface LeagueSetupOptions {
  /** The kind, with any admin weights applied. */
  kind: Pick<DraftKind, "defaults" | "defaultLineup" | "cpuProfile">;
  formats: readonly FormatChoice[];
  /** The league's one value format, from resolveLeagueContext. Null when it has none. */
  resolvedFormatSlug: string | null;
}

/** Null only when no format is offered, which is a failed read and not an answer. */
export function leagueSetup(
  league: LeagueFacts,
  { kind, formats, resolvedFormatSlug }: LeagueSetupOptions,
): LeagueSetup | null {
  const notes: LeagueSetupNote[] = [];
  const roster = readRoster(league.rosterPositions);
  const format = readFormat(league, formats, resolvedFormatSlug, roster !== null, notes);
  if (!format) return null;
  const teams = readTeams(league.totalRosters, kind.defaults.teams, notes);
  let lineup = roster?.lineup ?? kind.defaultLineup(format);
  const rounds = roster?.rounds ?? kind.defaults.rounds;
  if (!roster) {
    notes.push({
      field: "lineup",
      kind: "check",
      text:
        readSpots(league.rosterPositions).length > 0
          ? "We found no starting spots in your league that mock drafts have, so this is the usual lineup. Check the lineup and the rounds."
          : "We could not read your league's lineup, so this is the usual one. Check the lineup and the rounds.",
    });
  } else if (lineupProblem(lineup, rounds, format.isSuperflex, kind.cpuProfile)) {
    lineup = kind.defaultLineup(format);
    // The spots that were left out still took their rounds, so that is still said.
    notes.push(
      {
        field: "lineup",
        kind: "different",
        text: "Computer teams could not fill your league's lineup, so this is the usual one.",
      },
      ...roster.notes,
    );
  } else notes.push(...roster.fitted, ...roster.notes);
  const reserve = roster && reserveNote(league);
  if (reserve) notes.push(reserve);

  const name = cleanPublicName(league.name);
  return {
    leagueName: name || "your league",
    ...(name ? { roomName: fitRoomName(name, " mock draft") } : {}),
    formatSlug: format.slug,
    teams,
    rounds,
    lineup,
    notes,
  };
}
