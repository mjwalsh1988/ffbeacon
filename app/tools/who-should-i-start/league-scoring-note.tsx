/**
 * The line under the board that says whose scoring the points are in, when a
 * league is in the address. Nothing otherwise.
 */
export function LeagueScoringNote({
  side,
  usesLeagueScoring,
  readFailed,
  formatHeld,
  formatDisplay,
  scoringLabel,
}: {
  side: "offense" | "defense";
  usesLeagueScoring: boolean;
  /** The league's row could not be read, which is not the same as no league. */
  readFailed: boolean;
  /** False when we hold no format close to the league's own. */
  formatHeld: boolean;
  formatDisplay: string;
  /** The scoring the points are in: the format, or the IDP scoring on a defensive board. */
  scoringLabel: string;
}) {
  const className = "text-sm leading-relaxed text-ink-muted";
  if (readFailed) {
    return (
      <p className={className}>
        We could not read this league&apos;s scoring just now, so these points use {scoringLabel}.
        Reload to try again.
      </p>
    );
  }
  // The defensive board has its own line beside this one.
  if (side !== "offense" || !usesLeagueScoring) return null;
  return (
    <p className={className}>
      Projected points here use this league&apos;s own scoring, the same as its Lineups page. Recent
      form and the Reliability tab use {formatDisplay}
      {formatHeld ? ", the closest format we hold" : ""}.
    </p>
  );
}
