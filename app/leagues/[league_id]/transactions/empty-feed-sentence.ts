/**
 * What an empty activity feed says. A filtered empty result is about that
 * filter, never about the league's whole history.
 */
export function emptyFeedSentence(
  onlyTrades: boolean,
  week: number | null,
  teamFiltered: boolean,
): string {
  const things = onlyTrades ? "trades" : "transactions";
  if (week !== null) {
    return `No ${things} in week ${week}${teamFiltered ? " for the chosen team" : ""}.`;
  }
  if (teamFiltered) return `No ${things} for the chosen team.`;
  return onlyTrades
    ? "No trades in this league yet. Uncheck Trade in the filters to see waivers and free agent moves."
    : "No transactions match the current filters.";
}
