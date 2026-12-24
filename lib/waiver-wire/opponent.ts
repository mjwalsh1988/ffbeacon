/**
 * Who a player on the waiver board faces, and the words for it.
 *
 * The projection row's own opponent wins, because it is the team the points were
 * projected against. The feed leaves that column blank for most players who are
 * out or unprojected, so the week's schedule fills the gap from his team.
 *
 * NOTHING IS GUESSED. A bye is claimed only when the slate is complete and his
 * team is not in it. A slate we could not read, or hold only part of, answers
 * "unknown". The venue comes from the schedule alone, so without it the words
 * name the opponent and do not say home or away.
 *
 * Pure: no database, no clock. The read is ./slate.ts.
 */

/** One week's games, keyed by uppercase team code. Plain, so it caches. */
export type WeekSlate = Record<string, { opponent: string; isHome: boolean }>;

export type BoardOpponent =
  | { kind: "game"; team: string; isHome: boolean | null }
  | { kind: "bye" }
  | { kind: "no-team" }
  | { kind: "unknown" };

function code(team: string | null | undefined): string {
  return (team ?? "").trim().toUpperCase();
}

export function resolveOpponent(params: {
  /**
   * His team in the board's week. For a past week that is the team stored on
   * that week's row, never today's, which may be a different one.
   */
  team: string | null;
  /** On a past week a missing team is one we did not store, not "no team". */
  isPast: boolean;
  /** The opponent on his projection row. Null when blank or he has no row. */
  projectedOpponent: string | null;
  /** Null when the schedule read failed. */
  slate: WeekSlate | null;
  /** Teams a slate must hold before a missing one means a bye. */
  minCompleteTeams: number;
}): BoardOpponent {
  const { slate, minCompleteTeams } = params;
  const team = code(params.team);
  const game = team && slate ? slate[team] : undefined;

  const projected = code(params.projectedOpponent);
  if (projected) {
    // A player traded since the row was written has a different game on the
    // schedule, which says nothing about this one's venue.
    return {
      kind: "game",
      team: projected,
      isHome: game && game.opponent === projected ? game.isHome : null,
    };
  }
  if (!team) return { kind: params.isPast ? "unknown" : "no-team" };
  if (game) return { kind: "game", team: game.opponent, isHome: game.isHome };
  if (slate && Object.keys(slate).length >= minCompleteTeams) return { kind: "bye" };
  return { kind: "unknown" };
}

/** The line under the projection: "vs CHI", "at CHI", "Bye" and so on. */
export function opponentText(opponent: BoardOpponent): string {
  switch (opponent.kind) {
    case "game":
      if (opponent.isHome === null) return `Opponent ${opponent.team}`;
      return `${opponent.isHome ? "vs" : "at"} ${opponent.team}`;
    case "bye":
      return "Bye";
    case "no-team":
      return "No team";
    case "unknown":
      return "Opponent not available";
  }
}

/** The same fact inside a sentence, after "projects for 9.1 points". */
export function opponentClause(opponent: BoardOpponent): string {
  switch (opponent.kind) {
    case "game":
      return ` ${opponent.isHome === false ? "at" : "against"} ${opponent.team}`;
    case "bye":
      return " (bye)";
    case "no-team":
      return " (no team)";
    case "unknown":
      return " (opponent not available)";
  }
}
