import { Panel } from "@/components/dashboard-panel";
import type { BracketView } from "@/lib/league-schedule/bracket";
import { BracketSection } from "./bracket-section";

/**
 * The bracket view of the Matchups page: the championship bracket, then the
 * toilet bowl or consolation bracket. Server component.
 */
export function BracketBoard({
  brackets,
  sleeperLeagueId,
  linkUsername,
  ownRosterId,
}: {
  /** Null for a league that plays no bracket. */
  brackets: { championship: BracketView; losers: BracketView; outside?: string[] } | null;
  sleeperLeagueId: string;
  linkUsername: string | null;
  ownRosterId: number | null;
}) {
  if (!brackets) {
    return (
      <Panel title="Playoff bracket">
        <p className="text-sm leading-relaxed text-ink-muted">
          This league plays no playoff bracket, so there is none to show.
        </p>
      </Panel>
    );
  }
  const shared = { sleeperLeagueId, linkUsername, ownRosterId };
  return (
    <div className="space-y-12">
      <BracketSection view={brackets.championship} {...shared} />
      <BracketSection view={brackets.losers} {...shared} />
      {brackets.outside && brackets.outside.length > 0 && (
        <p className="text-sm leading-relaxed text-ink-muted">
          {`Not in either bracket: ${brackets.outside.join(", ")}.`}
        </p>
      )}
    </div>
  );
}
