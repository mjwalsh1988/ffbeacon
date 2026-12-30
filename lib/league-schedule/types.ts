/**
 * Shared shapes for the League Pulse Schedule section.
 *
 * Everything here is plain JSON: no Maps, no Dates, no class instances. The
 * schedule board and the matchup detail are both server components handing data
 * to client components, and anything that does not survive that boundary would
 * fail at render rather than at compile.
 *
 * The one rule that shows up in nearly every field below: A PROJECTION AND A
 * RESULT ARE NOT THE SAME KIND OF NUMBER, and neither is a zero. A player with
 * no published projection gets `null`, not `0`, because a zero looks like an
 * answer and would quietly drag a team total down. A week that has been played
 * carries `actual` and no projection; a week that has not carries the reverse.
 */

import type { NflGame } from "@/lib/nfl-opponent";

/** Position groups, in the order the matchup view renders them. */
export type SlotGroup =
  | "QB"
  | "RB"
  | "WR"
  | "TE"
  | "FLEX"
  | "SUPERFLEX"
  | "IDP"
  | "K"
  | "DEF";

/** One startable slot in a league, resolved for display. */
export type ScheduleSlot = {
  /** The raw roster_positions token: "RB", "SUPER_FLEX", "IDP_FLEX". */
  token: string;
  /** Short visible label: "RB", "SUPERFLEX", "W/T". */
  label: string;
  /** Spelled out for a screen reader: "wide receiver or tight end flex". */
  description: string;
  group: SlotGroup;
  /** False for a slot League Pulse does not project: every IDP slot while the IDP switch is off, and unmapped tokens (EDGE) either way. */
  projectable: boolean;
  /** Index in the league's own slot order. Ties break on this, so RB1 stays above RB2. */
  order: number;
};

/** One player as the matchup view shows them. */
export type SchedulePlayer = {
  /** FF Beacon player uuid. Null when the roster holds a Sleeper id we cannot resolve. */
  playerId: string | null;
  sleeperId: string;
  name: string;
  position: string;
  /** NFL team code. */
  team: string | null;
  /** Sleeper injury_status, verbatim. Null when healthy. */
  injuryStatus: string | null;
  /** NFL opponent that week, "SF". Null when there is none or it is not known. */
  nflOpponent: string | null;
  /**
   * Why there is no opponent, when that is known. Only "bye" may be said as a
   * bye; absent with no opponent reads as not available.
   */
  nflGame?: NflGame;
  /**
   * True when this player's team is at HOME that week, false on the road, null
   * when we could not find out.
   *
   * Null is a real third state and the UI has to respect it. Neither the weekly
   * projections nor the weekly stats carry a venue marker (both give `opponent`
   * as a bare code), so this comes from Sleeper's published season schedule, and
   * a failed or missing schedule fetch leaves it null. Printing "vs" on a null
   * would claim a home game for every road game, which is the reason the first
   * version of this feature printed no venue at all.
   */
  nflIsHome: boolean | null;
  /**
   * Opponent-strength multiplier applied, 1.0 when neutral. Null when the slot
   * is unprojectable or the player has no projection.
   */
  opponentMultiplier: number | null;
  /** How often this player met or beat their projection, 0 to 1. */
  beatRate: number | null;
  /** His game this week has not kicked off, so `actual` is null. Absent otherwise. */
  notPlayedYet?: true;
  /** No score to show, and the schedule that would say why could not be read. */
  scoreUnread?: true;
  /** Today's team, when `team` is an earlier one. The win chance clock reads it. */
  clockTeam?: string | null;
  /** Share of finished weeks he was projected or ruled out for that he played, 0 to 1. */
  availability: number | null;
  /** Ruled-out weeks counted in availability. Absent when none are. */
  availabilityRuledOut?: number;
  /** Set when availability could not be read. */
  availabilityUnread?: boolean;
  /** Recency-weighted reliability multiplier. */
  reliability: number | null;
  /** Projected points in the league's own scoring, fully adjusted. Null = no opinion. */
  projected: number | null;
  /** Spread of the weekly outcome. Null alongside a null projection. */
  sigma: number | null;
  /**
   * What they actually scored. Non-null once RESULTS ARE VISIBLE, which is a
   * final week or a week with points already on the board, and null before
   * that. Which of `actual` and `projected` a surface leads with is the
   * surface's decision: see MatchupView.resultsVisible.
   */
  actual: number | null;
  /** True when the player sits on IR or the taxi squad. */
  isInactive: boolean;
};

/** One filled or empty slot on one side of a matchup. */
export type MatchupSlotEntry = {
  slot: ScheduleSlot;
  /** Null when the manager left the slot empty. */
  player: SchedulePlayer | null;
};

/** A swap the manager could make to score more that week. */
export type BenchUpgrade = {
  /** Who to start. */
  inPlayer: SchedulePlayer;
  /**
   * Who they replace, and in which slot. An unfilled slot is carried by a
   * stand-in named "an empty slot" whose every number is null, because filling
   * a hole is an upgrade and the panel that renders this puts the name straight
   * into a sentence.
   */
  outPlayer: SchedulePlayer;
  slotLabel: string;
  /** Projected points gained by this one swap, on its own. */
  gain: number;
  /**
   * True when the incoming player is on IR or the taxi squad, so starting them
   * needs a roster move first. Sleeper will not let you simply slot them in.
   */
  requiresMove: boolean;
};

/** One team's half of a matchup. */
export type MatchupSide = {
  sleeperRosterId: number;
  rosterRowId: string | null;
  teamName: string;
  ownerHandle: string | null;
  ownerAvatarId: string | null;
  record: { wins: number; losses: number; ties: number };
  /** Power Pulse rank in this league. Null when the cache has no row. */
  pulseRank: number | null;
  slots: MatchupSlotEntry[];
  /** Sum of the set lineup's projections. Excludes unprojectable slots. */
  projectedTotal: number | null;
  /** The week this team was chopped, set only when it is out for this week. */
  outWeek?: number | null;
  /** Combined spread for the set lineup. */
  sigma: number | null;
  /** What the side actually scored. Non-null only on a final week. */
  actualTotal: number | null;
  /**
   * The league's own official points for this side, present whenever RESULTS
   * ARE VISIBLE: a final week, and a week with points already on the board.
   *
   * Deliberately separate from `actualTotal`, which stays final-only. A week in
   * progress DISPLAYS real points, and every retrospective figure beside them
   * (the optimal fill, the gap, each swap) stays graded on projections until
   * the week settles, because grading a Sunday afternoon against partial scores
   * tells a manager they left forty points on the bench when three of their
   * starters play at four o'clock. Same two switches, same reason, as the
   * Lineups board.
   */
  scoredTotal: number | null;
  /** Present and true when a commissioner set scoredTotal. */
  scoreOverridden?: boolean;
  /**
   * The best legal lineup, for comparison against the set one. Graded on the
   * same basis as the week: actual points once the week is final, projections
   * before then. A settled week's retrospective has to be answered with results.
   */
  optimalTotal: number | null;
  /**
   * optimalTotal minus what the set lineup was worth on the same basis, floored
   * at zero. On a final week that reads "you left 12.4 points on your bench";
   * before then, "12.4 projected points are sitting on it".
   */
  pointsLeftOnBench: number | null;
  /** Best single swaps available, strongest first. */
  benchUpgrades: BenchUpgrade[];
  /** Filled slots with no projection available. Drives the honest-total footnote. */
  unprojectedSlots: number;
};

/** A matchup that is one week of a two-week playoff round. */
export type MatchupRound = {
  leg: 1 | 2;
  /**
   * The final first-week points of these two teams. Set on the second week
   * only, and null there when the first week is not stored as final between
   * the same two teams.
   */
  first: { home: number; away: number } | null;
  /** The first week is stored between these two teams and is not final yet. */
  firstPending: boolean;
};

/** A whole matchup, both sides. */
export type MatchupView = {
  /** A schedule read failed. Nothing built from this view may be cached long. */
  scheduleUnread?: true;
  /** Absent for a one-week game. */
  round?: MatchupRound;
  /** Set in a chopped league, where an unpaired team has no bye and no bracket. */
  chopped?: boolean;
  week: number;
  season: number;
  isFinal: boolean;
  /** Behind the week in play with points on it, and not stamped final yet. */
  awaitingFinal?: boolean;
  /** True when this is the live NFL week, so numbers are still moving. */
  isCurrent: boolean;
  home: MatchupSide;
  /** Null when the roster is unpaired that week. */
  away: MatchupSide | null;
  /** Probability the home side outscores the away side. Null on a final week. */
  homeWinProb: number | null;
  /** True when the league publishes IDP slots we cannot project. */
  hasUnprojectableSlots: boolean;
  /**
   * True when real points should be the headline figure on every row: the week
   * is final, or somebody in it has already scored.
   *
   * "In progress" means POINTS ARE ON THE BOARD, not that the calendar says so.
   * Sleeper publishes the current week's matchup row from Tuesday with every
   * score at zero, so a switch decided by week number alone would label four
   * quiet days as live and print a lineup of 0.0s as though those were results.
   */
  resultsVisible: boolean;
};

/** One matchup as the week board and the team season list show it. */
export type ScheduleMatchup = {
  /** Sleeper's pairing key. Null when the roster is unpaired. */
  matchupId: number | null;
  week: number;
  isFinal: boolean;
  /** Behind the week in play with points on it, and not stamped final yet. */
  awaitingFinal?: boolean;
  home: ScheduleMatchupSide;
  away: ScheduleMatchupSide | null;
  /**
   * Chance the home side wins: the home set lineup against the away set
   * lineup, with points already scored banked (lib/league-schedule/win-chance.ts).
   * Current week only, because no other week has a lineup set yet. Null on a
   * final week, an unpaired roster, a chopped league, and any other week.
   */
  homeWinProb: number | null;
  /**
   * Which leg of a two-week playoff round this week is, or null. On leg 2 a
   * side's `roundTotal` is both weeks added, and `won` is decided on it.
   */
  leg?: 1 | 2 | null;
};

export type ScheduleMatchupSide = {
  sleeperRosterId: number;
  teamName: string;
  ownerHandle: string | null;
  ownerAvatarId: string | null;
  record: { wins: number; losses: number; ties: number };
  pulseRank: number | null;
  /** Actual points. Non-null on a final week and on one awaiting its final. */
  actual: number | null;
  /**
   * "Projected": the SET lineup's expected final total, points already scored
   * plus what its starters still project. Current week only, because no other
   * week has a lineup set yet. Null otherwise.
   */
  projectedSet?: number | null;
  /** Points on the board so far in a week being played. Null otherwise. */
  liveScore?: number | null;
  /**
   * The BEST lineup's projection, from the Power Pulse cache. The same number
   * the Power Pulse tab ranks on. Shown as "Best lineup", never as "Projected".
   */
  projectedOptimal: number | null;
  /** Spread that goes with projectedOptimal. */
  sigma: number | null;
  /**
   * Leg 2 of a two-week playoff round: both weeks added, once this week is
   * final. Null in every other week.
   */
  roundTotal?: number | null;
  /**
   * Points the manager is leaving on the bench, from the Power Pulse cache.
   * Non-null on the CURRENT week only: the cache holds one figure per team,
   * graded against the lineup set right now, so it says nothing about week 11.
   */
  pointsLeftOnBench: number | null;
  /**
   * True when this side won a final week. False covers three different things,
   * so it is not enough on its own to label an outcome: a loss, a tie, and a
   * roster with no opponent. Check `ScheduleMatchup.away === null` for the bye
   * before falling through to "Tied". Always false in a chopped league, where
   * nobody plays a head-to-head game, and on leg 1 of a two-week round.
   */
  won: boolean;
  /**
   * The week this team was chopped, set only when it is out for this week. Every
   * score and projection above is null when it is.
   */
  outWeek?: number | null;
};

/** One week of the schedule. */
export type ScheduleWeekView = {
  week: number;
  isFinal: boolean;
  awaitingFinal?: boolean;
  isCurrent: boolean;
  /** True when week >= the league's playoff_week_start. */
  isPlayoffWeek: boolean;
  matchups: ScheduleMatchup[];
};

/** A team, for the pickers and the insight panels. */
export type ScheduleTeam = {
  sleeperRosterId: number;
  rosterRowId: string;
  teamName: string;
  ownerHandle: string | null;
  /** rosters.owner_user_id, the Sleeper user id verbatim. Picking the reader's
   *  own team prefers it over the handle above, because a saved handle is a
   *  Sleeper USERNAME while ownerHandle is a DISPLAY NAME. */
  ownerUserId: string | null;
  /** rosters.co_owners. A co-owner is an owner for the purpose of "your team",
   *  and leaving them out found a co-owner's team on five surfaces and not on
   *  this one. lib/league-viewer.ts matchViewerRoster is the canonical rule. */
  coOwnerIds: string[];
  /** league_users.display_name for each co-owner, in the order of coOwnerIds. */
  coOwnerUsernames?: (string | null)[];
  /** The week this team was chopped, or null. Null in any league that does not chop. */
  eliminatedWeek?: number | null;
  ownerAvatarId: string | null;
  record: { wins: number; losses: number; ties: number };
  pointsFor: number;
  pulseRank: number | null;
  /** Remaining strength of schedule, opponent points per week. */
  sosPoints: number | null;
  /** 1 is the HARDEST remaining schedule. */
  sosRank: number | null;
};

/** Whether the games left can be ranked, and if not, why. */
export type SosState = "ready" | "season-over" | "no-schedule" | "not-scored";

/** Everything the schedule board renders from. */
export type ScheduleBoard = {
  season: number;
  currentWeek: number;
  playoffWeekStart: number;
  weeks: ScheduleWeekView[];
  teams: ScheduleTeam[];
  /** Weeks Sleeper never answered for. Non-empty means the slate is incomplete. */
  missingWeeks: number[];
  /** True when Sleeper has published no slate at all for this league. */
  noScheduleYet: boolean;
  sosState: SosState;
  /** True when no Power Pulse row exists, so projections are unavailable. */
  projectionsUnavailable: boolean;
  /**
   * True when Sleeper's NFL state could not be read, so `currentWeek` was
   * inferred from the stored slate (the first week not yet final).
   */
  weekFromStored: boolean;
  /**
   * A chopped (guillotine) league.
   *
   * Sleeper publishes a full paired slate for one and the pairing decides
   * nothing: the lowest score in the whole league goes out each week, whoever
   * it was drawn against. Every projected point on the board is still real and
   * still worth reading; the win probability against a nominal opponent is
   * not, so it is not computed, and the page says why rather than leaving a
   * column of dashes to be read as missing data.
   */
  chopped: boolean;
};

/** One row of the strength-of-schedule panel. */
export type SosRow = {
  sleeperRosterId: number;
  teamName: string;
  /** Sleeper handle, shown under the name. Team names change; handles do not. */
  ownerHandle: string | null;
  /** Opponent points per remaining week. */
  remainingPoints: number | null;
  /** 1 is the hardest remaining schedule. */
  remainingRank: number | null;
  /** Average points scored by opponents already faced. Null before any games. */
  playedPoints: number | null;
  /** 1 is the hardest schedule so far. */
  playedRank: number | null;
};

/** One row of the luck panel. */
export type LuckRow = {
  sleeperRosterId: number;
  teamName: string;
  /** Sleeper handle, shown under the name. Team names change; handles do not. */
  ownerHandle: string | null;
  record: { wins: number; losses: number; ties: number };
  /** Wins if this team had played every other team every week. */
  allPlayWins: number;
  allPlayLosses: number;
  /** Real win rate minus all-play win rate. Positive means lucky. */
  luck: number;
  /** 1 is the luckiest. */
  luckRank: number;
  /** Rank by total points scored, 1 is the most. */
  pointsRank: number;
};

/** The closest and least close game in one week. */
export type WeekSpotlight = {
  week: number;
  closest: ScheduleMatchup | null;
  mismatch: ScheduleMatchup | null;
};

/** A run of consecutive weeks, with how hard it is. */
export type ScheduleStretch = {
  startWeek: number;
  endWeek: number;
  /** Average opponent projected points across the run. */
  opponentPoints: number;
};

/** How often two teams meet. */
export type HeadToHeadCount = {
  sleeperRosterId: number;
  opponentRosterId: number;
  opponentName: string;
  meetings: number[];
};
