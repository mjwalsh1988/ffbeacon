/**
 * The Manager Decisions share image's content, and the sentence that
 * describes it.
 *
 * One pure function decides what goes on the card and the copy button reads
 * the same object back as a sentence, so a reader who never sees the picture
 * hears exactly what it shows. Same arrangement as the leaderboards card
 * (lib/league-leaderboards/share.ts).
 *
 * NOTHING HERE GRADES ANYTHING. Every figure comes off the stored ledger view
 * (lib/league-manager-ledger-data.ts). The three league-wide figures are
 * buildLedgerHeadline's, the same call the page's tiles make, and every number
 * is worded by components/manager-ledger/format.ts, so the card cannot round
 * or phrase a figure differently from the page it links to.
 *
 * THE ORDER IS THE PAGE'S ORDER. The leaderboard ranks by the share of their
 * own points each manager started. Best ball has no lineup decisions, so there
 * the rows follow points rank, exactly as the table on the page does.
 *
 * A missing figure is printed in words ("Not measured", "Not ranked yet"),
 * never as a zero.
 */

import type { LedgerView, LedgerViewTeam } from "@/lib/league-manager-ledger-data";
import { buildLedgerHeadline } from "@/lib/manager-ledger/leaders";
import {
  pct,
  pts,
  rankWords,
  record,
  type LedgerWords,
} from "@/components/manager-ledger/format";

/** Managers listed on the card, in leaderboard order. */
export const LEDGER_SHARE_ROWS = 5;

export type LedgerShareTile = { label: string; value: string };

export type LedgerShareRow = {
  sleeperRosterId: number;
  /** The leaderboard rank, or null for a team with too few weeks to rank. */
  rank: number | null;
  teamName: string;
  /** "@handle", or null when printing it would repeat the team name. */
  owner: string | null;
  /** What the big figure is: "Started" or "Points". */
  figureLabel: string;
  /** The big figure, already in words. */
  figure: string;
  /** The rest of the row as one line of words. */
  detail: string;
};

export type LedgerShareCard = {
  /** "6 finished weeks of 2026". */
  scope: string;
  teamCount: number;
  /** What the rows are ordered by, as the page's own helper line says it. */
  orderedBy: string;
  /** The league-wide figures the page opens with. The first is the hero. */
  tiles: LedgerShareTile[];
  rows: LedgerShareRow[];
};

/** The page's table order: efficiency rank, or points rank in best ball. */
function leaderboardOrder(teams: LedgerViewTeam[], words: LedgerWords): LedgerViewTeam[] {
  if (words.gradesLineups) return teams;
  return [...teams].sort(
    (a, b) =>
      (a.scoringRank ?? Number.POSITIVE_INFINITY) -
        (b.scoringRank ?? Number.POSITIVE_INFINITY) ||
      a.sleeperRosterId - b.sleeperRosterId,
  );
}

function rowFor(team: LedgerViewTeam, total: number, words: LedgerWords): LedgerShareRow {
  const identity = {
    sleeperRosterId: team.sleeperRosterId,
    teamName: team.teamName,
    owner: team.ownerLabel,
  };
  const recordPart = `${words.recordLabel.toLowerCase()} ${record(team.actualRecord)}`;

  if (!words.gradesLineups) {
    return {
      ...identity,
      rank: team.scoringRank,
      figureLabel: "Waiver points",
      figure: pts(team.waiverPointsStarted),
      detail: [
        recordPart,
        team.tradeCount === 0 ? "no trades" : `trade net ${pts(team.tradeNet)}`,
      ].join(", "),
    };
  }

  return {
    ...identity,
    rank: team.efficiencyRank,
    figureLabel: "Started",
    figure: pct(team.efficiency),
    detail: [
      `${pts(team.pointsLeft)} points left behind`,
      recordPart,
      `${rankWords(team.scoringRank, total)} on points`,
    ].join(", "),
  };
}

/**
 * Null when there is nothing graded to show: no teams, or no finished week.
 * A caller draws its waiting card instead of a leaderboard of nothing.
 */
export function buildLedgerShareCard(view: LedgerView, words: LedgerWords): LedgerShareCard | null {
  if (view.teams.length === 0 || view.gradedWeeks.length === 0) return null;

  const total = view.teams.length;
  const weeks = view.gradedWeeks.length;
  const headline = buildLedgerHeadline(view.teams, weeks);

  const tiles: LedgerShareTile[] = words.gradesLineups
    ? [
        { label: words.winsLeftLabel, value: String(headline.winsLeftOnBench) },
        { label: "Points left behind", value: headline.pointsLeft.toFixed(1) },
        {
          label: "Average started",
          value:
            headline.averageEfficiency === null
              ? "Not ranked yet"
              : `${Math.round(headline.averageEfficiency * 100)}%`,
        },
      ]
    : [
        { label: "Finished weeks", value: String(headline.gradedWeeks) },
        { label: "Teams", value: String(total) },
      ];

  return {
    scope: `${weeks} finished week${weeks === 1 ? "" : "s"} of ${view.season}`,
    teamCount: total,
    orderedBy: words.gradesLineups
      ? "Ordered by the share of their own points each manager started"
      : "Ordered by points scored",
    tiles,
    rows: leaderboardOrder(view.teams, words)
      .slice(0, LEDGER_SHARE_ROWS)
      .map((team) => rowFor(team, total, words)),
  };
}

function nameWithOwner(teamName: string, owner: string | null): string {
  return owner ? `${teamName} (${owner})` : teamName;
}

/** The card as a sentence, for the copy button's confirmation. */
export function describeLedger(view: LedgerView, words: LedgerWords, leagueName: string): string {
  const card = buildLedgerShareCard(view, words);
  if (!card) return `Manager decisions for ${leagueName}: no finished weeks have been graded yet.`;
  const tiles = card.tiles.map((t) => `${t.label}: ${t.value}`).join(", ");
  const rows = card.rows
    .map(
      (r) =>
        `${r.rank ?? "Not ranked"}. ${nameWithOwner(r.teamName, r.owner)}, ${r.figureLabel.toLowerCase()} ${r.figure}, ${r.detail}`,
    )
    .join("; ");
  return `Manager decisions for ${leagueName}, ${card.scope}. League totals: ${tiles}. ${card.orderedBy}, top ${card.rows.length} of ${card.teamCount}: ${rows}.`;
}
