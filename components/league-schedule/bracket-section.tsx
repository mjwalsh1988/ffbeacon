import type { BracketView } from "@/lib/league-schedule/bracket";
import { BracketEntrants } from "./bracket-entrants";
import { BracketHeader } from "./bracket-header";
import { BracketRounds } from "./bracket-rounds";
import { TITLE } from "./bracket-shared";

/** One bracket: its head, who is in it, then its rounds. Server component. */
export function BracketSection({
  view,
  sleeperLeagueId,
  linkUsername,
  ownRosterId,
}: {
  view: BracketView;
  sleeperLeagueId: string;
  linkUsername: string | null;
  ownRosterId: number | null;
}) {
  const id = view.style === "championship" ? "bracket-championship" : "bracket-losers";
  const seeds = new Map(
    view.entrants.flatMap((e) => (e.seed === null ? [] : [[e.team.rosterId, e.seed] as const])),
  );

  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <BracketHeader id={id} style={view.style} />
      <div className="pt-6">
        {view.state !== "ready" ? (
          <p className="text-sm leading-relaxed text-ink-muted">
            {view.state === "not_started"
              ? `The bracket is set when the playoffs start in week ${view.playoffWeekStart}.`
              : view.state === "failed"
                ? "We could not read this bracket from Sleeper. Open the page again in a few minutes."
                : view.style === "championship"
                  ? "Sleeper has no bracket for this league."
                  : `This league has no ${TITLE[view.style].toLowerCase()}.`}
          </p>
        ) : (
          <>
            <BracketEntrants view={view} ownRosterId={ownRosterId} />
            <div className="mt-8">
              <BracketRounds
                id={id}
                view={view}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                ownRosterId={ownRosterId}
                seeds={seeds}
                toilet={view.style === "toilet"}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
