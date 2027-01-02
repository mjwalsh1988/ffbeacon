/**
 * The dynasty startup draft kind (plan sections 6.1, 9.3 and 17).
 *
 * Owns which formats a dynasty startup offers, its default lineup, how its pool
 * is assembled from loaded players and rookie picks, its list orders and its
 * default computer weights. Data reads are injected, so this file stays pure.
 */

import { isSuperflexFormat, isTepFormat } from "@/lib/on-the-clock/recommend";
import { isBestBall } from "@/lib/rankings-formats";
import { cpuModeProfiles, offeredCpuModes } from "../cpu-modes";
import {
  type CpuWeights,
  type DraftKind,
  type FormatChoice,
  type FormatRow,
  type LineupSlots,
  type OrderingChoice,
  type PlayerEntry,
  type PoolEntry,
  type PoolInput,
  type RookiePickEntry,
  type RoomDefaults,
} from "../types";

export const DYNASTY_DEFAULTS: Readonly<RoomDefaults> = {
  formatSlug: "dynasty-ppr-sflex",
  teams: 12,
  rounds: 20,
  draftOrder: "snake",
  seatOrder: "random",
  pickTimerSeconds: 60,
  cpuAutopick: true,
  cpuPickSpeedSeconds: 2,
  rookiePicks: false,
  rookieRounds: 4,
  watch: "anyone",
  chat: true,
};

/** Plan section 6: one superflex spot in superflex formats, no K or DEF. */
export function dynastyDefaultLineup(format: Pick<FormatChoice, "isSuperflex">): LineupSlots {
  return { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: format.isSuperflex ? 1 : 0, K: 0, DEF: 0 };
}

export const DYNASTY_CPU_WEIGHTS: CpuWeights = {
  scoutCount: 60,
  candidateCount: 30,
  superflexQbNudge: 1,
  tePremiumTeNudge: 1,
  tePremiumStarShare: 0.88,
  starLead: 1.6,
  waitLeft: 2,
  waitRounds: 4,
  waitRoundsOneSpot: 3,
  runPull: 0.2,
  runTurnsAt: 3,
  roomPatienceSpread: 0.3,
  topFallSpread: 1,
  maxReachTierBreak: 1,
  valueOverrideRatio: 0.12,
  maxQbOneQb: 3,
  maxQbSuperflex: 4,
  maxTe: 4,
  maxPositionShare: 0.5,
  // Rookie picks hold their value late in a draft, so no weight alone stops a team
  // from taking four or five in a row.
  maxRookiePicksInARow: 3,
  rookiePickMaxOpenStarters: 2,
  // Plan section 9.4. Values alone can leave one spot open far longer, because a
  // bench player worth 12 percent more keeps winning.
  lineupGraceRounds: 3,
  kickerDefenseFinalRounds: 2,
  topPickOdds: [70, 20, 10],
  rules: {
    firstRoundReach: 2.5,
    earlyRounds: 10,
    stashFromRound: 20,
    stashEvery: 5,
    deepRoster: 24,
    deepRosterTePremium: 20,
    veryDeepRoster: 28,
    teamsForThirdQb: 12,
    wideFloorFrom: 14,
    wideSpares: 2,
    // A startup held late in a season is for the next one.
    lateSeasonWeek: 15,
  },
  modes: cpuModeProfiles(offeredCpuModes("dynasty-startup")),
};

export const DYNASTY_ORDERINGS: OrderingChoice[] = [
  { id: "values", label: "FF Beacon rankings", requiresBoard: false },
  { id: "adp", label: "Sleeper ADP", requiresBoard: false },
  { id: "name", label: "A to Z", requiresBoard: false },
  { id: "my_board", label: "My rankings", requiresBoard: true },
  { id: "staff_board", label: "Staff rankings", requiresBoard: true },
];

/** Active dynasty rows the source covers, minus best ball, in display order. */
export function dynastyFormats(rows: FormatRow[], supported: string[] | null): FormatChoice[] {
  return rows
    .filter(
      (row) =>
        row.isActive &&
        row.leagueType === "dynasty" &&
        !isBestBall(row.slug) &&
        (supported === null || supported.includes(row.slug)),
    )
    .sort(
      (a, b) =>
        (a.displayOrder ?? Number.MAX_SAFE_INTEGER) - (b.displayOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.slug.localeCompare(b.slug),
    )
    .map((row) => {
      const noSlots: LineupSlots = { QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
      return {
        slug: row.slug,
        displayName: row.displayName,
        scoringType: row.scoringType,
        isSuperflex: row.isSuperflex || isSuperflexFormat(row.slug, noSlots),
        isTePremium: row.tePremiumBonus > 0 || isTepFormat(row.slug),
        tePremiumBonus: row.tePremiumBonus,
      };
    });
}

/**
 * Players by FF Beacon rank, then rookie picks by round and slot. Kickers and
 * defenses are left out when the lineup has no spot for them.
 */
export function assembleDynastyPool(
  input: PoolInput,
  players: PlayerEntry[],
  rookiePicks: RookiePickEntry[],
): PoolEntry[] {
  const ranked = players
    .filter((p) => !((p.position === "K" || p.position === "DEF") && input.lineup[p.position] === 0))
    .sort((a, b) => a.overallRank - b.overallRank || a.playerId.localeCompare(b.playerId));
  const picks = input.rookiePicks
    ? [...rookiePicks].sort((a, b) => a.round - b.round || a.slot - b.slot)
    : [];
  return [...ranked, ...picks];
}

export const dynastyStartupKind: DraftKind = {
  slug: "dynasty-startup",
  label: "Dynasty startup",
  defaults: DYNASTY_DEFAULTS,
  async formats(loaders) {
    const [rows, supported] = await Promise.all([
      loaders.loadFormatRows(),
      loaders.loadSupportedFormatSlugs(),
    ]);
    return dynastyFormats(rows, supported);
  },
  defaultLineup: dynastyDefaultLineup,
  async buildPool(input, loaders, now) {
    const [{ players, adpAsOf }, rookiePicks] = await Promise.all([
      loaders.loadPlayers(input),
      input.rookiePicks ? loaders.loadRookiePicks(input) : Promise.resolve([]),
    ]);
    return {
      formatSlug: input.formatSlug,
      projectionSource: input.projectionSource,
      adpAsOf,
      capturedAt: now.toISOString(),
      entries: assembleDynastyPool(input, players, rookiePicks),
    };
  },
  orderings: DYNASTY_ORDERINGS,
  cpuProfile: DYNASTY_CPU_WEIGHTS,
  supportsRookiePicks: true,
};
