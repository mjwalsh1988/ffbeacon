/**
 * Where one team stands in a chopped league. Pure: no I/O, no clock.
 *
 * Elimination is the test, not an empty roster: some chopped rosters still hold
 * a player, and a league with `disable_elimination` set can record eliminations.
 *
 * `chopped` must come from the league read that already applies
 * `isChoppedLeague` (loadLeague(...).chopped), never from `settings.type` alone.
 */

/** The week this team went out, or null. Null in any league that does not chop. */
export function choppedOutWeek(
  chopped: boolean,
  eliminatedWeek: number | null | undefined,
): number | null {
  if (!chopped) return null;
  return eliminatedWeek ?? null;
}

/** Out before `week` is played. The chop week itself was played. */
export function isOutForWeek(outWeek: number | null, week: number): boolean {
  return outWeek !== null && week > outWeek;
}

/** A team with no players, or one that was chopped, cannot have a blueprint. */
export function canHaveBlueprint(team: {
  chopped: boolean;
  eliminatedWeek: number | null | undefined;
  playerCount: number;
}): boolean {
  return team.playerCount > 0 && choppedOutWeek(team.chopped, team.eliminatedWeek) === null;
}
