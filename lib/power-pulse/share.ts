/**
 * The Power Pulse share image's content, and the sentence that describes it.
 *
 * One pure function decides what goes on the card and the copy button reads
 * the same object back as a sentence, so a reader who never sees the picture
 * hears exactly what it shows. Same arrangement as the leaderboards card
 * (lib/league-leaderboards/share.ts).
 *
 * NOTHING HERE COMPUTES A FIGURE. Every number comes off the stored Power
 * Pulse view (lib/league-power-pulse-data.ts) and is worded by the same
 * helpers the page uses (components/power-pulse/odds-format.ts), so the card
 * cannot round or phrase a number differently from the page it links to. The
 * team the card leads with is chosen by pickFavorite in
 * lib/league-pulse-favorite.ts, the one function that already answers "who
 * wins this league" for the overview rail.
 *
 * A missing figure is printed in words ("No odds yet", "No projection"),
 * never as a zero.
 */

import type { PowerPulseView, PulseTeam } from "@/lib/league-power-pulse-data";
import { pickFavorite } from "@/lib/league-pulse-favorite";
import { ownerLine } from "@/lib/team-label";
import {
  oddsSummary,
  pctOdds,
  playedRecordText,
  projectedRecordText,
} from "@/components/power-pulse/odds-format";

/** Teams listed on the card, in Power Pulse order. */
export const POWER_PULSE_SHARE_ROWS = 5;

export type PowerPulseShareRow = {
  sleeperRosterId: number;
  /** Power Pulse rank, or null for a team the model did not rank. */
  rank: number | null;
  teamName: string;
  /** "@handle", or null when printing it would repeat the team name. */
  owner: string | null;
  /** The Power Pulse score as the page prints it. */
  pulse: string;
  /** The record and odds as one line of words. */
  detail: string;
};

export type PowerPulseShareHeadline = {
  /** "Projected champion", "Champion", "Last one standing" or "Top of the Power Pulse". */
  label: string;
  teamName: string;
  owner: string | null;
  /** What the big figure is: "To win it all". */
  figureLabel: string;
  /** The big figure, already in words. */
  figure: string;
  /** The line under the name, or null when the model has nothing to say. */
  note: string | null;
  /** How many other teams print the same odds. 0 when the favorite is alone. */
  tiedWith: number;
};

export type PowerPulseShareCard = {
  /** "Preseason", "Through week 6", "Playoffs" or "Final". */
  scope: string;
  teamCount: number;
  headline: PowerPulseShareHeadline;
  rows: PowerPulseShareRow[];
};

/** A figure whose text is a chance keeps its label; a word stands on its own. */
function figureWords(figure: { label: string; text: string }): string {
  const isChance = figure.text.endsWith("%") || figure.text === "No odds yet";
  return isChance ? `${figure.label}: ${figure.text}` : figure.text;
}

function scopeText(view: PowerPulseView): string {
  if (view.playoffPhase === "complete") return "Final";
  if (view.playoffPhase === "playoffs") return "Playoffs";
  return view.preseason ? "Preseason" : `Through week ${view.throughWeek}`;
}

/** The record half of a row: what a team is projected to do, or what it did. */
function recordWords(team: PulseTeam, view: PowerPulseView): string {
  if (team.chopped) {
    return team.expectedWeeksAlive !== null
      ? `${team.expectedWeeksAlive.toFixed(1)} more weeks`
      : "No projection";
  }
  if (view.playoffPhase === "playoffs" || view.playoffPhase === "complete") {
    return `${playedRecordText(team.record)} regular season`;
  }
  return team.projectedRecord !== null
    ? `${projectedRecordText(team.projectedRecord)} projected`
    : "No projection";
}

function rowFor(team: PulseTeam, view: PowerPulseView): PowerPulseShareRow {
  const odds = oddsSummary(team, view.playoffPhase);
  const parts = [recordWords(team, view)];
  const secondary = figureWords(odds.secondary);
  const primary = figureWords(odds.primary);
  parts.push(secondary);
  // After the season both figures can be the same word ("Missed playoffs").
  if (primary !== secondary) parts.push(primary);
  return {
    sleeperRosterId: team.sleeperRosterId,
    rank: team.pulseRank,
    teamName: team.teamName,
    owner: ownerLine(team.teamName, team.ownerHandle),
    pulse: String(team.powerPulse),
    detail: parts.join(", "),
  };
}

function headlineFor(view: PowerPulseView): PowerPulseShareHeadline | null {
  const picked = pickFavorite(
    view.teams.map((team) => ({
      roster_id: team.rosterRowId,
      playoff: team.playoff,
      power_pulse: team.powerPulse,
      pulse_rank: team.pulseRank,
      title_odds: team.titleOdds,
      playoff_odds: team.playoffOdds,
      projected_wins: team.projectedWins,
      projected_losses: team.projectedLosses,
      chopped: team.chopped,
      survive_all_odds: team.surviveAllOdds,
      chop_odds_this_week: team.chopOddsThisWeek,
      through_week: view.throughWeek,
      generated_at: view.generatedAt ?? "",
    })),
  );
  if (!picked) return null;
  const team = view.teams.find((t) => t.rosterRowId === picked.row.roster_id);
  if (!team) return null;

  const identity = {
    teamName: team.teamName,
    owner: ownerLine(team.teamName, team.ownerHandle),
  };

  if (team.playoff?.status === "champion") {
    return {
      ...identity,
      label: "Champion",
      figureLabel: "Regular season record",
      figure: playedRecordText(team.record),
      note: "The title game is played.",
      tiedWith: 0,
    };
  }

  if (team.chopped) {
    if (team.surviveAllOdds === null || team.surviveAllOdds <= 0) {
      return topOfThePulse(team, identity);
    }
    return {
      ...identity,
      label: "Last one standing",
      figureLabel: "To outlast them all",
      figure: pctOdds(team.surviveAllOdds),
      note:
        team.expectedWeeksAlive !== null
          ? `${team.expectedWeeksAlive.toFixed(1)} more weeks on average`
          : null,
      tiedWith: picked.tiedWith,
    };
  }

  if (team.titleOdds === null || team.titleOdds <= 0) {
    return topOfThePulse(team, identity);
  }
  return {
    ...identity,
    label: "Projected champion",
    figureLabel: "To win it all",
    figure: pctOdds(team.titleOdds),
    note:
      view.playoffPhase === "playoffs"
        ? team.playoff?.seed != null
          ? `Seed ${team.playoff.seed}, ${playedRecordText(team.record)} in the regular season`
          : null
        : team.projectedRecord !== null
          ? `${projectedRecordText(team.projectedRecord)} projected record`
          : null,
    tiedWith: picked.tiedWith,
  };
}

/**
 * The headline for a league whose simulation produced no title or survival
 * odds yet: the top team by Power Pulse, named for what it is. No odds figure
 * is printed, because there is none.
 */
function topOfThePulse(
  team: PulseTeam,
  identity: { teamName: string; owner: string | null },
): PowerPulseShareHeadline {
  return {
    ...identity,
    label: "Top of the Power Pulse",
    figureLabel: "Power Pulse score",
    figure: String(team.powerPulse),
    note: "No title odds yet",
    tiedWith: 0,
  };
}

/** Null when the view holds no teams, so a caller never draws an empty card. */
export function buildPowerPulseShareCard(view: PowerPulseView): PowerPulseShareCard | null {
  if (view.teams.length === 0) return null;
  const headline = headlineFor(view);
  if (!headline) return null;
  return {
    scope: scopeText(view),
    teamCount: view.teams.length,
    headline,
    rows: view.teams.slice(0, POWER_PULSE_SHARE_ROWS).map((team) => rowFor(team, view)),
  };
}

function nameWithOwner(teamName: string, owner: string | null): string {
  return owner ? `${teamName} (${owner})` : teamName;
}

/** The card as a sentence, for the copy button's confirmation. */
export function describePowerPulse(view: PowerPulseView, leagueName: string): string {
  const card = buildPowerPulseShareCard(view);
  if (!card) return `Power Pulse for ${leagueName}: nothing has been calculated yet.`;
  const h = card.headline;
  const tie =
    h.tiedWith > 0 ? `, tied with ${h.tiedWith} other team${h.tiedWith === 1 ? "" : "s"}` : "";
  const lead = `${h.label}: ${nameWithOwner(h.teamName, h.owner)}, ${h.figureLabel.toLowerCase()} ${h.figure}${tie}.`;
  const rows = card.rows
    .map(
      (r) =>
        `${r.rank ?? "Unranked"}. ${nameWithOwner(r.teamName, r.owner)}, Power Pulse ${r.pulse}, ${r.detail}`,
    )
    .join("; ");
  return `Power Pulse for ${leagueName}, ${card.scope.toLowerCase()}. ${lead} Top ${card.rows.length} of ${card.teamCount} teams: ${rows}.`;
}
