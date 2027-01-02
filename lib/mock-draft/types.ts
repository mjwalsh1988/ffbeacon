/**
 * Mock draft shared types.
 *
 * Owns the shapes every other mock draft module builds on (room settings, the
 * pool and its entry ids, picks, seats, live events, computer team plans,
 * orderings and the draft kind contract). Settings are checked in settings.ts and
 * rookie picks are numbered in rookie-picks.ts. Pure and safe in the browser: no
 * database, no React, no fetch.
 */

import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import type { SlotModel } from "@/lib/on-the-clock/recommend";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import type { CpuModeProfile } from "./cpu-modes/types";

// ---------------------------------------------------------------------------
// Formats and lineups
// ---------------------------------------------------------------------------

/** A format a room can be drafted in. */
export interface FormatChoice {
  slug: string;
  displayName: string;
  /** Scoring type of the format, used for the drafter stats (plan 12.13). */
  scoringType: string;
  isSuperflex: boolean;
  isTePremium: boolean;
  /** Extra points per tight end catch. 0 when the format has none. */
  tePremiumBonus: number;
}

/** The lineup slots, in the order they are shown. */
export const LINEUP_SLOT_KEYS = [
  "QB",
  "RB",
  "WR",
  "TE",
  "FLEX",
  "SUPER_FLEX",
  "K",
  "DEF",
] as const;

export type LineupSlotKey = (typeof LINEUP_SLOT_KEYS)[number];

/** Starting slot counts. Same shape as the On The Clock SlotModel. */
export type LineupSlots = SlotModel;

/**
 * Allowed count per slot, inclusive. K and DEF stop at 1 because computer teams
 * take them only in the last two rounds. settings.ts also checks the lineup
 * against the number of rounds.
 */
export const LINEUP_SLOT_LIMITS: Record<LineupSlotKey, { min: number; max: number }> = {
  QB: { min: 0, max: 3 },
  RB: { min: 0, max: 5 },
  WR: { min: 0, max: 6 },
  TE: { min: 0, max: 3 },
  FLEX: { min: 0, max: 5 },
  SUPER_FLEX: { min: 0, max: 2 },
  K: { min: 0, max: 1 },
  DEF: { min: 0, max: 1 },
};

export function starterCount(lineup: LineupSlots): number {
  return LINEUP_SLOT_KEYS.reduce((sum, key) => sum + lineup[key], 0);
}

// ---------------------------------------------------------------------------
// Room settings (plan section 6)
// ---------------------------------------------------------------------------

export const DRAFT_KIND_SLUGS = ["dynasty-startup"] as const;
export type DraftKindSlug = (typeof DRAFT_KIND_SLUGS)[number];

export const TEAM_COUNT_OPTIONS = [10, 12, 14, 16] as const;
export type TeamCount = (typeof TEAM_COUNT_OPTIONS)[number];

export const MIN_ROUNDS = 10;
export const MAX_ROUNDS = 30;
export const ROUND_OPTIONS: readonly number[] = Array.from(
  { length: MAX_ROUNDS - MIN_ROUNDS + 1 },
  (_, i) => MIN_ROUNDS + i,
);

export const DRAFT_ORDER_TYPES = ["snake", "snake_3rr", "linear"] as const;
export type DraftOrderType = (typeof DRAFT_ORDER_TYPES)[number];

export const SEAT_ORDER_OPTIONS = ["random", "manual"] as const;
export type SeatOrderMode = (typeof SEAT_ORDER_OPTIONS)[number];

/** Seconds per pick. Null means no timer. */
export const PICK_TIMER_OPTIONS = [null, 30, 60, 90, 120, 300] as const;
export type PickTimerSeconds = (typeof PICK_TIMER_OPTIONS)[number];

/** Seconds a computer team waits before it picks. 0 is instant. */
export const CPU_SPEED_OPTIONS = [0, 2, 5] as const;
export type CpuPickSpeedSeconds = (typeof CPU_SPEED_OPTIONS)[number];

export const ROOKIE_ROUND_OPTIONS = [1, 2, 3, 4] as const;
export type RookieRounds = (typeof ROOKIE_ROUND_OPTIONS)[number];

export const WATCH_OPTIONS = ["anyone", "seated"] as const;
export type WatchAccess = (typeof WATCH_OPTIONS)[number];

export const ROOM_NAME_MIN_LENGTH = 1;
export const ROOM_NAME_MAX_LENGTH = 60;

export interface RoomSettings {
  roomName: string;
  draftKind: DraftKindSlug;
  formatSlug: string;
  teams: TeamCount;
  rounds: number;
  lineup: LineupSlots;
  draftOrder: DraftOrderType;
  seatOrder: SeatOrderMode;
  pickTimerSeconds: PickTimerSeconds;
  cpuAutopick: boolean;
  cpuPickSpeedSeconds: CpuPickSpeedSeconds;
  rookiePicks: boolean;
  /** Only used when rookiePicks is on. */
  rookieRounds: RookieRounds;
  watch: WatchAccess;
  chat: boolean;
}

/** The settings that can be changed while a draft is paused (plan section 6). */
export const LIVE_SETTING_KEYS = ["pickTimerSeconds", "cpuAutopick", "cpuPickSpeedSeconds"] as const;
export type LiveSettings = Pick<RoomSettings, (typeof LIVE_SETTING_KEYS)[number]>;

/** A kind's defaults. The lineup comes from its defaultLineup(format). */
export type RoomDefaults = Omit<RoomSettings, "roomName" | "draftKind" | "lineup">;

// ---------------------------------------------------------------------------
// Pool entries
// ---------------------------------------------------------------------------

/** Season production from draft_value_targets. Null figures are unknown, not 0. */
export interface ProductionFigures {
  season: number;
  pointsAboveReplacement: number | null;
}

/** The figures a drafter reads (plan 12.13). Every null is shown in words. */
export interface DrafterStats {
  /** The season the finish, points per game and total describe. */
  season: number | null;
  positionFinish: number | null;
  pointsPerGame: number | null;
  totalPoints: number | null;
  /** 0 to 1. Null when there are not enough games. */
  beatRate: number | null;
  /** The weeks the beat rate was measured over. Set with it. Absent in pools frozen before it was kept. */
  gradedWeeks?: number;
  /**
   * Each week of the season above, points over or under his projection (weekly-beats.ts).
   * Absent for a rookie, past the first 300 players, and when the read failed.
   */
  weekly?: (number | "out" | null)[];
  /** Why the season figures are null, when they are. */
  missingReason: "rookie" | "did_not_play" | null;
}

/** 1 hurt now, 2 repeat injuries, 3 high risk (plan 12.16). */
export type InjuryLevel = 1 | 2 | 3;

export interface SeasonMissedGames {
  season: number;
  gamesMissed: number;
}

/** Current injury (plan 12.15) and injury history (plan 12.16). */
export interface InjuryInfo {
  /** Current status as the player profile shows it, null when none reported. */
  status: string | null;
  bodyPart: string | null;
  /** YYYY-MM-DD the current injury was first listed, when known. */
  startedOn: string | null;
  /** Null means no flag. */
  level: InjuryLevel | null;
  missedBySeason: SeasonMissedGames[] | null;
  /** Seasons the server counted as missed time, at the admin's threshold. */
  seasonsMissed: number;
  limitedHistory: boolean;
  /** Settled when the draft starts: he is listed out, but heals before the next season (availability.ts). */
  shortTerm?: true;
}

/**
 * The change in his market value, in the room's own source and format, over the 30 days
 * before the draft started, as the rankings page works it out: without FF Beacon's own
 * formula adjustments, which the value beside it includes.
 */
export interface ValueTrend {
  /** Whole points, up or down. */
  change: number;
  /** Within the site's 2 percent, so it is called flat. */
  flat?: true;
}

/**
 * Where startup drafts on the site took him, as pick numbers in a 12 team draft: how many
 * drafts took him, his earliest pick, his latest, the middle one, and the season of them.
 */
export type RealDrafts = [drafts: number, earliest: number, latest: number, middle: number, season: number];

export interface PlayerEntry {
  kind: "player";
  entryId: string;
  /** players.id */
  playerId: string;
  sleeperId: string | null;
  name: string;
  /** Last name first, from buildSortName in lib/draft-tracker/order.ts. */
  sortName: string;
  position: DraftPosition;
  nflTeam: string | null;
  /** Age in years with its fraction (24.6). Round down to show it. */
  ageDecimal: number | null;
  isRookie: boolean;
  /** Null when no value is stored. Shown in words, never as zero. */
  value: number | null;
  /** The default list order. Never order players by value. */
  overallRank: number;
  positionRank: number;
  /** FF Beacon value tier, used for the computer's reach penalty. */
  tier: number;
  adp: number | null;
  production: ProductionFigures | null;
  stats: DrafterStats | null;
  /** Null with no 30 days of history. Absent in older pools and when the read failed. */
  trend30?: ValueTrend | null;
  /** Absent with fewer than 10 drafts, in older pools and when the read failed. */
  realDrafts?: RealDrafts;
  /** Set when the read failed twice at draft start, so a missing figure says nothing about him. */
  trendUnread?: true;
  realDraftsUnread?: true;
  /** Left out of the snapshot when there is none, to keep it small. */
  injury?: InjuryInfo | null;
  /** Set when his injuries were not in the answer, so nothing may be read from injury. */
  injuryUnknown?: true;
}

/**
 * One rookie pick still on offer, for display. Every one carries the same
 * entryId, because a browser can only ask for the next one. Use poolEntryKey
 * where a unique key is needed.
 */
export interface RookiePickEntry {
  kind: "rookie_pick";
  entryId: string;
  classYear: number;
  round: number;
  /** Position within the rookie round, 1 to the team count. */
  slot: number;
  /** Null when no market value exists. Never shown as zero. */
  estimatedValue: number | null;
}

export type PoolEntry = PlayerEntry | RookiePickEntry;

/** The pool as frozen for a room (plan section 15). Deleted when it finishes. */
export interface PoolSnapshot {
  formatSlug: string;
  /** The one projection source behind the production and beat rate figures. */
  projectionSource: string;
  /**
   * When the room's ADP list last changed (ISO date or time): one date for the whole
   * pool, taken from the players drafted first, not a date for any one player. Null
   * when no change was found in the history read, even where players have an ADP.
   */
  adpAsOf: string | null;
  /** ISO time the pool was read. */
  capturedAt: string;
  /** Players by overall rank, then every rookie pick from 1.01. */
  entries: PoolEntry[];
}

// ---------------------------------------------------------------------------
// Entry ids: "p:{players.id}" for a player, "r:{classYear}" for the next rookie
// pick of that class.
//
// A rookie pick's number ("2027 1.01") is never stored or sent. The server and
// every browser work it out by ordering the room's rookie picks by seq
// (numberRookiePicks in rookie-picks.ts), so a change, removal or rollback
// renumbers the rest with no extra data in the event.
// ---------------------------------------------------------------------------

export type ParsedEntryId =
  | { kind: "player"; playerId: string }
  | { kind: "rookie_pick"; classYear: number };

export function playerEntryId(playerId: string): string {
  return `p:${playerId}`;
}

export function rookiePickEntryId(classYear: number): string {
  return `r:${classYear}`;
}

/** "p:" and a uuid is the longest entry id. */
const MAX_ENTRY_ID_LENGTH = 38;
const PLAYER_ID_PATTERN = /^p:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const ROOKIE_ID_PATTERN = /^r:(20\d{2}|2100)$/;

/**
 * Reads untrusted input. Null unless it is exactly a canonical entry id (a lower
 * case uuid, or a class year from 2000 to 2100).
 */
export function parseEntryId(input: unknown): ParsedEntryId | null {
  if (typeof input !== "string" || input.length > MAX_ENTRY_ID_LENGTH) return null;
  const player = PLAYER_ID_PATTERN.exec(input);
  if (player) return { kind: "player", playerId: player[1] };
  const rookie = ROOKIE_ID_PATTERN.exec(input);
  return rookie ? { kind: "rookie_pick", classYear: Number(rookie[1]) } : null;
}

/** Unique within a pool, for list keys only. Not an entry id for rookie picks. */
export function poolEntryKey(entry: PoolEntry): string {
  return entry.kind === "player" ? entry.entryId : `${entry.entryId}:${entry.round}:${entry.slot}`;
}

// ---------------------------------------------------------------------------
// Picks, seats and computer plans
// ---------------------------------------------------------------------------

export const PICK_MAKERS = ["member", "computer", "timer", "owner"] as const;
export type PickMadeBy = (typeof PICK_MAKERS)[number];

/**
 * What a pick row keeps about a player, as it was at pick time. Results and any
 * later ADP read these after the pool snapshot is gone (plan 21.2).
 */
export interface SavedPlayer {
  kind: "player";
  entryId: string;
  playerId: string;
  name: string;
  position: DraftPosition;
  nflTeam: string | null;
  overallRank: number;
  value: number | null;
}

/** A rookie pick row keeps only its class. Its number comes from seq. */
export interface SavedRookiePick {
  kind: "rookie_pick";
  entryId: string;
  classYear: number;
}

export interface PickRecord {
  /** Overall pick number, from 1. */
  pickNo: number;
  round: number;
  /** Seat number, 1 to the team count. */
  seat: number;
  /**
   * Commit sequence, assigned by the database. It only goes up within a room and
   * is never reused. Filling a removed pick or changing a pick takes a new one.
   */
  seq: number;
  /** ISO time of the commit that set seq. */
  pickedAt: string;
  madeBy: PickMadeBy;
  /** True once the owner has replaced what was picked here. */
  changed: boolean;
}

export type PlayerRoomPick = PickRecord & SavedPlayer;
export type RookieRoomPick = PickRecord & SavedRookiePick;
export type RoomPick = PlayerRoomPick | RookieRoomPick;

/** The fields a pick row keeps from the pool entry that was taken. */
export function savedPickFields(entry: PoolEntry): SavedPlayer | SavedRookiePick {
  if (entry.kind === "rookie_pick") {
    return { kind: "rookie_pick", entryId: entry.entryId, classYear: entry.classYear };
  }
  const { entryId, playerId, name, position, nflTeam, overallRank, value } = entry;
  return { kind: "player", entryId, playerId, name, position, nflTeam, overallRank, value };
}

/**
 * What the owner chose for a computer team: a mode's slug, or the word for random.
 * The modes are listed in cpu-modes/index.ts, never here.
 */
export type CpuPlan = string;
/** A mode's slug, once random has been settled at room start. */
export type ResolvedCpuPlan = string;

/** A seat as the room shows it. It carries no account id on purpose. */
export interface Seat {
  seat: number;
  occupant: "member" | "computer";
  displayName: string | null;
  teamName: string | null;
  badge: MemberBadge | null;
  /** The owner's choice for a computer team. Null for a person. */
  cpuPlan: CpuPlan | null;
  /** The plan in use, set when the draft starts. Null before that and for a person. */
  resolvedCpuPlan: ResolvedCpuPlan | null;
  autopick: boolean;
  lastSeenAt: string | null;
}

// ---------------------------------------------------------------------------
// Room status and live events (plan 7.2)
// ---------------------------------------------------------------------------

export const ROOM_STATUSES = ["lobby", "live", "paused", "complete", "closed"] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

interface Versioned {
  /** The room's version, one higher on every committed change. */
  v: number;
}

/** Who caused an event. Spoken lines are made from it (announce-lines.ts). */
interface Acted {
  /**
   * Public display name of the person who acted. Null when the name is missing,
   * which is read as "The room owner".
   */
  actorName: string | null;
}

/** What the owner did to remove picks. */
export type PickRemovedAction = "remove" | "undo" | "rewind";

/**
 * Why a seat changed.
 * "take": a person took it. "leave": the person in it left by themselves.
 * "open": the owner gave it to the computer. "autopick": the owner switched
 * autopick on or off. "auto": autopick changed by itself (two missed picks, or
 * the member came back). "edit": a name, team name, plan or order change.
 */
export type SeatAction = "take" | "leave" | "open" | "autopick" | "auto" | "edit";

/**
 * Payload per broadcast event name. Times are ISO. A browser fills in a pick's
 * saved fields from its own pool with savedPickFields.
 */
export interface RoomEventPayloads {
  /** actorName is used when madeBy is "owner". */
  pick: Versioned & Acted & {
    pickNo: number;
    seat: number;
    entryId: string;
    seq: number;
    pickedAt: string;
    madeBy: PickMadeBy;
    /** Null when that was the last pick. */
    nextPickNo: number | null;
    deadlineAt: string | null;
  };
  pick_changed: Versioned & Acted & {
    pickNo: number;
    oldEntryId: string;
    newEntryId: string;
    seq: number;
    pickedAt: string;
    madeBy: PickMadeBy;
  };
  pick_removed: Versioned & Acted & {
    action: PickRemovedAction;
    pickNos: number[];
    currentPickNo: number;
    /** The pick "Undo" takes back next, null when there is none. Missing means read state. */
    lastPickNo?: number | null;
    deadlineAt: string | null;
  };
  state: Versioned & Acted & {
    status: RoomStatus;
    /** True when the room paused or closed itself because nobody was here. */
    automatic: boolean;
    /** The new owner's seat when the room changed hands, otherwise null. */
    newOwnerSeat: number | null;
    deadlineAt: string | null;
    pausedRemainingMs: number | null;
    /** The pick "Undo" takes back next, null when there is none. Missing means read state. */
    lastPickNo?: number | null;
    /**
     * Only the settings that changed. In the lobby any setting here means read state
     * again, because teams may have been added, removed or moved.
     */
    settings: Partial<Omit<RoomSettings, "draftKind"> & { rookieClassYear: number | null }>;
  };
  seat: Versioned & Acted & { action: SeatAction } & Omit<Seat, "lastSeenAt">;
  /** A system line (name null) is for the screen only and is never spoken. */
  chat: Versioned & {
    /**
     * A uuid the sender's browser made and sent with the message, so the sender
     * knows its own line even when the event beats the answer.
     */
    messageId: string;
    /** Null for a watcher and for a system line. Display only: seats change hands. */
    seat: number | null;
    /** The sender's random key in this one room. Null for a system line. */
    senderKey: string | null;
    /** Null for a system line. */
    name: string | null;
    badge: MemberBadge | null;
    text: string;
    sentAt: string;
  };
  chat_removed: Versioned & { messageId: string };
}

export type RoomEventName = keyof RoomEventPayloads;
export type RoomEvent = {
  [Name in RoomEventName]: { event: Name; payload: RoomEventPayloads[Name] };
}[RoomEventName];

// ---------------------------------------------------------------------------
// Computer picking weights (plan 9.3 and 12.17)
// ---------------------------------------------------------------------------

/** The computer drafter's numbers that depend on how long a draft kind is and when it is held. */
export interface DraftKindRules {
  /** In round 1 a team only takes a player that our rank or ADP puts in this many rounds. */
  firstRoundReach: number;
  /** The rounds a mode's early limit on hurt players covers. */
  earlyRounds: number;
  /** Past this round, the limit on hurt players grows by 1 for each stashEvery rounds. */
  stashFromRound: number;
  stashEvery: number;
  /** A roster this deep has room for one more tight end, or superflex quarterback. */
  deepRoster: number;
  /** Tight ends score more in tight end premium, so a third is worth a spot sooner. */
  deepRosterTePremium: number;
  /** And this deep, for a fourth superflex quarterback, or a third with one quarterback spot. */
  veryDeepRoster: number;
  /** In a smaller league a starter can be found later, so nobody carries a third for one spot. */
  teamsForThirdQb: number;
  /** With this many players, backs and receivers cover their spots, the flex spots and wideSpares more. */
  wideFloorFrom: number;
  wideSpares: number;
  /** From this week on, a short injury is over before the season being drafted for. Past the last week means never. */
  lateSeasonWeek: number;
}

/**
 * What every computer team in a room shares, plus each mode's profile by slug. A room
 * freezes the whole object when it starts.
 */
export interface CpuWeights {
  /** Best players left by FF Beacon rank a team looks at, before its own opinion. */
  scoutCount: number;
  /** Of those, how many it weighs up. */
  candidateCount: number;
  superflexQbNudge: number;
  tePremiumTeNudge: number;
  /**
   * Share of a star tight end's worth a team counts in tight end premium. The stored values
   * already pay him the premium, and nobody likes to spend the first pick on one.
   */
  tePremiumStarShare: number;
  /** Times the middle starter's value a quarterback or tight end is worth when he is a star nobody waits on. */
  starLead: number;
  /** With this many good enough ones likely left at its next pick, a team is easy about waiting. */
  waitLeft: number;
  /** Rounds past his price until a team stops waiting, where the lineup starts two or more there. */
  waitRounds: number;
  /** The same where it starts one. */
  waitRoundsOneSpot: number;
  /** How much of its patience a team loses in a full run. 0 means no run draws anyone in. */
  runPull: number;
  /** Quarterbacks or tight ends in a row after which the next teams start to let the run go by. */
  runTurnsAt: number;
  /** How much calmer or more nervous than usual a whole room can be. 0.3 is up to 30 percent. */
  roomPatienceSpread: number;
  /**
   * How much a mode's topFall differs by player and room. At 1 it runs from 0.6 to 2 times
   * the number, for the best three to 1 times. At 0 the limit is the same pick in every draft.
   */
  topFallSpread: number;
  /** Value tiers a pick may drop before the reach penalty starts. */
  maxReachTierBreak: number;
  /** A value this far above the best lineup-filling option wins anyway. */
  valueOverrideRatio: number;
  maxQbOneQb: number;
  maxQbSuperflex: number;
  maxTe: number;
  /** Most of a team's picks at one position, as a share of all rounds. */
  maxPositionShare: number;
  /** The most rookie picks a team takes back to back. */
  maxRookiePicksInARow: number;
  rookiePickMaxOpenStarters: number;
  /** A starting lineup is full by the round equal to its size plus this many. */
  lineupGraceRounds: number;
  kickerDefenseFinalRounds: number;
  /** Chances for the best, second and third totals. */
  topPickOdds: readonly [number, number, number];
  rules: DraftKindRules;
  modes: Readonly<Record<string, CpuModeProfile>>;
}

// ---------------------------------------------------------------------------
// List orderings (plan 10.1)
// ---------------------------------------------------------------------------

export const ORDERING_IDS = ["values", "adp", "name", "my_board", "staff_board"] as const;
export type OrderingId = (typeof ORDERING_IDS)[number];

export interface OrderingChoice {
  id: OrderingId;
  label: string;
  /** True when the order comes from a ranking board (a Beacon Plus feature). */
  requiresBoard: boolean;
}

/** The order a member chose for their own list. */
export type OrderingSelection =
  /** A null format means the room's own format. */
  | { id: "values"; formatSlug: string | null }
  | { id: "adp" }
  | { id: "name" }
  /** A null boardId: the board was deleted and the copy of it stays in use. */
  | { id: "my_board"; boardId: string | null }
  | { id: "staff_board"; boardId: string | null };

// ---------------------------------------------------------------------------
// Draft kinds (plan section 17)
// ---------------------------------------------------------------------------

/** A format_configs row, as a loader hands it over. */
export interface FormatRow {
  slug: string;
  displayName: string;
  leagueType: string;
  scoringType: string;
  isActive: boolean;
  isSuperflex: boolean;
  tePremiumBonus: number;
  displayOrder: number | null;
}

export interface PoolInput {
  formatSlug: string;
  teams: TeamCount;
  lineup: LineupSlots;
  rookiePicks: boolean;
  rookieRounds: RookieRounds;
  rookieClassYear: number;
  /** Resolved through lib/projections/source.ts. Part of every pool cache key. */
  projectionSource: string;
}

export interface LoadedPlayers {
  players: PlayerEntry[];
  /** One date for the whole list, as on PoolSnapshot. */
  adpAsOf: string | null;
}

/** The data reads a kind needs. Injected so the kind stays pure. */
export interface KindLoaders {
  loadFormatRows(): Promise<FormatRow[]>;
  /** The FF Beacon source's supported_format_slugs. Null means every format. */
  loadSupportedFormatSlugs(): Promise<string[] | null>;
  loadPlayers(input: PoolInput): Promise<LoadedPlayers>;
  /** Every pick of the class, built with buildRookiePickEntries. */
  loadRookiePicks(input: PoolInput): Promise<RookiePickEntry[]>;
}

export interface DraftKind {
  slug: DraftKindSlug;
  label: string;
  defaults: RoomDefaults;
  formats(loaders: Pick<KindLoaders, "loadFormatRows" | "loadSupportedFormatSlugs">): Promise<FormatChoice[]>;
  defaultLineup(format: FormatChoice): LineupSlots;
  buildPool(
    input: PoolInput,
    loaders: Pick<KindLoaders, "loadPlayers" | "loadRookiePicks">,
    now: Date,
  ): Promise<PoolSnapshot>;
  orderings: OrderingChoice[];
  cpuProfile: CpuWeights;
  supportsRookiePicks: boolean;
}

/** The setup page's ADP date. changed false: no change was found back to this date. */
export interface AdpDate {
  date: string;
  changed: boolean;
}

/** By format slug. Null: not read. A format with no ADP is left out. */
export type AdpDates = Readonly<Record<string, AdpDate | null>>;
