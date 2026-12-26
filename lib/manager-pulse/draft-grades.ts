/**
 * Two separate figures about a manager's drafts. They are never mixed.
 *
 * Pure. load.ts reads the stored rows and hands them here.
 *
 * 1. THE DRAFT GRADE is On The Clock's own, read from
 *    on_the_clock_draft_snapshots and never recomputed. On The Clock grades a
 *    draft only when somebody opens it there, so most drafts have none.
 *
 * 2. THE ADP SCORE is worked out here, for every finished draft that is not an
 *    auction, graded or not. It asks one thing: did this team get players
 *    later than drafts usually take them, against the rest of the same room.
 *    It is not a grade and is never shown under that word.
 *
 * HOW THE ADP SCORE IS MADE
 *   Each pick is compared with the room ADP stored in draft_market_adp for that
 *   format, player pool and season. The comparison is a ratio (natural log of
 *   pick over ADP), so ten picks late in round one counts for more than ten
 *   picks late in round fourteen. The usual ratio for that pick number is then
 *   taken off (see USUAL_LOG_RATIO). A team's average is compared with the other
 *   teams in the room, what its draft slot usually brings is taken off too (see
 *   SLOT_ROWS), and the result is placed on a 0 to 100 scale by the same
 *   curve On The Clock uses, which puts an average team at 50.
 *
 *   Only drafts of a size and format measured for their slots get a score. In any
 *   other the slot alone can move it by 20 points or more, and it would be read
 *   as a fact about the manager.
 *
 *   It uses no player values. Only today's values are complete, and scoring a
 *   2023 draft on them would score what happened later, not the draft.
 */

import { isAdpEligibleDraftType, normalizePick } from "@/lib/draft-value/room-adp";
import { zScores, zToDisplay } from "@/lib/power-pulse/math";

/** A player taken in fewer drafts than this has somebody's ADP, not a market's. */
export const MIN_PICKS_FOR_ROOM_ADP = 5;
/** A team needs this many priced picks, and at least half of its picks priced. */
export const MIN_PRICED_PICKS = 3;
/** A curve over fewer teams than this says nothing about any one of them. */
export const MIN_SCORED_TEAMS = 4;

/**
 * The usual ln(pick / ADP) at each pick number, on a 12-team scale, as
 * [pick, ratio] points. Read between points on the log of the pick.
 *
 * WHY IT IS TAKEN OFF. Nobody can take the first player later than pick 1, and
 * an average ADP is always later than that, so an early pick looks like a reach
 * whoever makes it. Measured 2026-12-26 over 354,010 picks from full drafts and
 * 24,548 from rookie drafts, keepers and auctions left out, ADPs with 5 or more
 * picks. One curve serves every league size, so it does not make the slots even
 * on its own: SLOT_ROWS does the rest.
 */
const USUAL_LOG_RATIO: Record<"everyone" | "rookies", readonly (readonly [number, number])[]> = {
  everyone: [
    [1, -0.7], [2, -0.44], [4, -0.4], [6, -0.26], [12, -0.25], [24, -0.2], [40, -0.16],
    [60, -0.12], [80, -0.09], [100, -0.05], [120, 0.015], [160, 0.12], [240, 0.08],
    [300, 0.08], [360, 0.125], [420, 0.23],
  ],
  rookies: [
    [1, -0.11], [2, -0.345], [3, -0.205], [5, -0.04], [7, -0.06], [10, -0.145], [14, -0.12],
    [20, -0.11], [24, -0.065], [28, 0], [36, 0.05], [44, 0.1], [48, 0.14], [52, 0.21], [60, 0.31],
  ],
};

/** The room a score is worked out for. */
export type ScoredRoom = {
  draftType: string | null;
  teams: number | null;
  /** The value format the draft is stored under. */
  formatSlug: string | null;
  /** The league's lineup slots, as Sleeper names them. */
  rosterPositions: readonly string[];
  bestBall: boolean;
};

type SlotRow = {
  pool: "everyone" | "rookies";
  draftType: "snake" | "linear";
  formats: readonly string[];
  /** Whether best ball drafts were measured and found to follow this row. */
  bestBall: boolean;
  /** One figure per slot, so its length is the league size. */
  usualZ: readonly number[];
};

const SUPERFLEX_DYNASTY = ["dynasty-ppr-sflex", "dynasty-ppr-tep-sflex"] as const;

/**
 * How far above or below its room a team lands from its draft slot alone, after
 * the curve, in standard deviations.
 *
 * ONE ROW PER FORMAT AND LEAGUE SIZE, because the first rounds differ. With 12
 * teams the first pick costs a superflex team far more than a one-QB team, so
 * one shared row left superflex running from 45 to 56 by slot.
 *
 * A DRAFT WITH NO ROW GETS NO SCORE. A row needs about 150 drafts: each offset
 * is an average, so it is out by about 29 points over the square root of the
 * number of drafts, and 150 keeps that near 2. Under about 90 drafts it is out
 * by 3 or more, as large as much of what it would correct.
 *
 * Measured 2026-12-26. Drafts, then average score by slot, lowest to highest,
 * before and after:
 *   full, one QB, 10 teams 163: 44 to 56, then 50 to 52
 *   full, one QB, 12 teams 272: 42 to 60, then 50 to 51
 *   full, one QB, 18 teams 285: 41 to 60, then 50 to 52
 *   full, superflex, 12 teams 287: 39 to 57, then 50 to 51
 *   rookie, superflex, 12 teams 299: 46 to 56, then 49 to 51
 *
 * Within the superflex rows, tight end premium, dynasty against redraft and (in
 * full drafts) best ball were compared and no difference could be shown. In
 * one-QB drafts there are too few of tight end premium, dynasty and best ball to
 * say, and in any draft too few with two QB slots or defensive players, so none
 * of those is scored.
 */
const SLOT_ROWS: readonly SlotRow[] = [
  {
    pool: "everyone",
    draftType: "snake",
    formats: ["redraft-ppr-std"],
    bestBall: false,
    usualZ: [-0.2, 0.02, 0.04, 0.01, 0.07, 0.16, 0.07, 0.03, 0.01, -0.23],
  },
  {
    pool: "everyone",
    draftType: "snake",
    formats: ["redraft-ppr-std"],
    bestBall: false,
    usualZ: [-0.09, 0.01, -0.17, -0.06, -0.02, 0.19, 0.28, 0.21, 0.1, 0.04, -0.24, -0.29],
  },
  {
    pool: "everyone",
    draftType: "snake",
    formats: ["redraft-ppr-std"],
    bestBall: false,
    usualZ: [0.32, 0.31, -0.27, -0.18, 0.13, 0.09, 0.21, 0.19, 0.06, 0.08, -0.14, 0.08, -0.03, -0.11, -0.11, -0.12, -0.19, -0.32],
  },
  {
    pool: "everyone",
    draftType: "snake",
    formats: [...SUPERFLEX_DYNASTY, "redraft-ppr-sflex", "redraft-ppr-tep-sflex"],
    bestBall: true,
    usualZ: [-0.39, -0.07, 0.09, 0.19, -0.01, 0.03, 0.01, 0.23, 0.02, -0.09, 0.11, -0.08],
  },
  {
    pool: "rookies",
    draftType: "linear",
    formats: SUPERFLEX_DYNASTY,
    bestBall: false,
    usualZ: [0.12, -0.02, 0.15, 0, 0.15, 0.21, 0.04, -0.04, -0.1, 0.05, 0.06, -0.09],
  },
];

const IDP_SLOTS = new Set(["DL", "LB", "DB", "IDP_FLEX"]);

/** The slot offsets for a room, or null when its size or format was not measured. */
function slotOffsets(picks: readonly RoomPick[], room: ScoredRoom): readonly number[] | null {
  const slots = room.rosterPositions;
  // No lineup on file means we cannot rule out the formats below.
  if (slots.length === 0 || slots.some((slot) => IDP_SLOTS.has(slot))) return null;
  if (slots.filter((slot) => slot === "QB").length > 1) return null;
  const pool = picks.find((p) => p.playerPool !== null)?.playerPool;
  const row = SLOT_ROWS.find(
    (r) =>
      r.pool === pool &&
      r.draftType === room.draftType &&
      r.usualZ.length === room.teams &&
      room.formatSlug !== null &&
      r.formats.includes(room.formatSlug) &&
      (r.bestBall || !room.bestBall),
  );
  return row?.usualZ ?? null;
}

/** The usual ln(pick / ADP) for a pick already on the 12-team scale. */
export function usualLogRatio(pick: number, playerPool: string | null): number {
  const points = USUAL_LOG_RATIO[playerPool === "rookies" ? "rookies" : "everyone"];
  const next = points.findIndex(([at]) => at >= pick);
  if (next === -1) return points[points.length - 1][1];
  if (next === 0) return points[0][1];
  const [lowPick, low] = points[next - 1];
  const [highPick, high] = points[next];
  const along = Math.log(pick / lowPick) / Math.log(highPick / lowPick);
  return low + (high - low) * along;
}

export type RoomPick = {
  rosterId: number | null;
  pickNo: number;
  isKeeper: boolean;
  /** "everyone" or "rookies", as the pick is stored. */
  playerPool: string | null;
  /** Room ADP on a 12-team scale, or null when unknown or too thin. */
  adp: number | null;
};

/**
 * One team's ADP score, 0 to 100, from every pick in the room. Null when the
 * room or the team has too few priced picks, for an auction, where the pick
 * number is only the bidding order, and for a draft whose size or format has
 * no slot offsets.
 */
export function adpScoreFromRoom(
  picks: readonly RoomPick[],
  room: ScoredRoom,
  rosterId: number,
): number | null {
  if (!isAdpEligibleDraftType(room.draftType)) return null;
  const offsets = slotOffsets(picks, room);
  if (offsets === null) return null;

  const byTeam = new Map<number, { made: number; ratios: number[]; firstPick: number }>();
  for (const pick of picks) {
    if (pick.rosterId === null || pick.isKeeper) continue;
    const team = byTeam.get(pick.rosterId) ?? { made: 0, ratios: [], firstPick: Infinity };
    team.made += 1;
    team.firstPick = Math.min(team.firstPick, pick.pickNo);
    if (pick.adp !== null && pick.adp > 0 && pick.pickNo > 0) {
      const at = normalizePick(pick.pickNo, room.teams);
      team.ratios.push(Math.log(at / pick.adp) - usualLogRatio(at, pick.playerPool));
    }
    byTeam.set(pick.rosterId, team);
  }

  const usable = [...byTeam.entries()].filter(
    ([, t]) => t.ratios.length >= MIN_PRICED_PICKS && t.ratios.length * 2 >= t.made,
  );
  const mine = usable.findIndex(([id]) => id === rosterId);
  if (mine === -1 || usable.length < MIN_SCORED_TEAMS) return null;

  const averages = usable.map(([, t]) => t.ratios.reduce((sum, r) => sum + r, 0) / t.ratios.length);
  // A team with no first round pick of its own has no slot to correct for.
  const usualZ = offsets[usable[mine][1].firstPick - 1] ?? 0;
  return zToDisplay(zScores(averages)[mine] - usualZ, { min: 0, max: 100, sharpness: 1 });
}

/** The stored On The Clock score for one roster, or null when there is none. */
export function storedGradeFor(grades: unknown, rosterId: number): number | null {
  if (!Array.isArray(grades)) return null;
  for (const entry of grades) {
    if (!entry || typeof entry !== "object") continue;
    const { rosterId: id, score } = entry as { rosterId?: unknown; score?: unknown };
    if (id !== rosterId) continue;
    return typeof score === "number" && Number.isFinite(score) ? score : null;
  }
  return null;
}
