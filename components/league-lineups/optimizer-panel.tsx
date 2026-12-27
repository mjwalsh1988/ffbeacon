/**
 * What the optimizer would change, and what each change is worth.
 *
 * THE LIST IS A PLAN, NOT A MENU. Every move comes out of ONE optimal fill (see
 * lib/league-lineups/build.ts), so making all of them produces exactly the
 * "Best lineup" figure in the summary above, and the gains add up to exactly
 * the gap. That is why the panel is allowed to say "these changes are worth
 * 14.2 points" as a single sentence: a list of independent best-swaps could not
 * make that claim, because taking the first changes what the second is worth.
 *
 * ORDERED LIST, DELIBERATELY. `<ol>` says there is a sequence and how long it
 * is, which is the first thing a screen reader user needs from a set of
 * instructions. A `<ul>` of divs would say neither.
 *
 * Server component. Presentational only.
 */

import Link from "next/link";
import { ArrowRight, CheckCircle2, Wand2 } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";
import { PlayerHeadshot } from "@/components/player-headshot";
import { fmtPoints } from "@/components/league-schedule/format";
import { whoShouldIStartHref } from "@/lib/who-should-i-start-href";
import type { LineupMove, LineupOptimization } from "@/lib/league-lineups/types";

/** Positions the start/sit tool can project; anything else it refuses. */
export const START_SIT_POSITIONS: ReadonlySet<string> = new Set([
  "QB",
  "RB",
  "WR",
  "TE",
  "K",
  "DEF",
]);

/** The two names Who Should I Start opens with, or null when a swap has no
 *  call to make there: an empty slot, or a position the tool does not take. */
function comparablePlayers(move: LineupMove): [string, string] | null {
  const { inPlayer, outPlayer } = move;
  if (!outPlayer) return null;
  if (!START_SIT_POSITIONS.has(inPlayer.position)) return null;
  if (!START_SIT_POSITIONS.has(outPlayer.position)) return null;
  // Commas separate the players in ?p=, so none may sit inside a name.
  const clean = (name: string) => name.replace(/,/g, " ").trim();
  const names: [string, string] = [clean(inPlayer.name), clean(outPlayer.name)];
  return names[0] && names[1] ? names : null;
}

export function OptimizerPanel({
  optimization,
  isFinal,
  week,
  defenderSlots = 0,
  idpEnabled = false,
  lockedSlotCount = 0,
  lineupUnread = false,
  compare,
}: {
  optimization: LineupOptimization;
  isFinal: boolean;
  week: number;
  /** Ungraded slots held by a named defender; said apart from unmatched players. */
  defenderSlots?: number;
  /**
   * The IDP switch (plan R-25). Decides the reason given for an ungraded
   * defender: not projected at all while off, no projection this week once on.
   */
  idpEnabled?: boolean;
  /** Live week: starting slots whose player has kicked off, held in place. */
  lockedSlotCount?: number;
  /** Which starters have kicked off could not be read, so no change is suggested. */
  lineupUnread?: boolean;
  /**
   * The league and roster for the Who Should I Start link on each swap
   * (CK-T411). Passed only while the page is giving advice and the league jobs
   * switch is on; no link is drawn on a settled week either way.
   */
  compare?: { sleeperLeagueId: string; sleeperRosterId: number };
}) {
  const { moves, pointsLeftOnBench, unavailable, unlistedGain } = optimization;
  const ungradedSlotCount = Math.max(0, optimization.ungradedSlotCount - defenderSlots);

  // Something is on the bench, but every remaining swap is worth less than half
  // a point. That is a different answer from "your lineup is optimal", and the
  // summary above is already showing the gap, so saying nothing here would
  // leave two figures on one screen that do not reconcile.
  const onlyTinyMoves = moves.length === 0 && unlistedGain > 0;

  const helper = isFinal
    ? `What the best legal lineup for week ${week} would have scored, graded on what players actually did.`
    : lockedSlotCount > 0
      ? `${lockedSlotCount} ${lockedSlotCount === 1 ? "starter has" : "starters have"} kicked off and keep their points. Only the open slots are optimized.`
      : `The changes that get your week ${week} lineup to the highest projected score it can reach.`;

  return (
    <Panel
      id="lineup-optimizer"
      eyebrow="Optimize"
      title={isFinal ? "What would have scored more" : "Changes worth making"}
      helper={helper}
      headingLevel={2}
    >
      {lineupUnread ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          We could not check which week {week} games have started, so no changes are suggested right now. Reload the
          page to try again.
        </p>
      ) : unavailable ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          Nobody on this roster has a published projection for week {week}, so there is no
          best lineup to compare yours against. This fills in once Sleeper publishes the
          week.
        </p>
      ) : moves.length === 0 ? (
        <div className="flex items-start gap-3 py-4">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <p className="text-sm leading-relaxed text-ink">
            {onlyTinyMoves ? (
              <>
                <span className="font-semibold">Your lineup is as good as it matters.</span>{" "}
                <span className="text-ink-muted">
                  The best swap left is worth {fmtPoints(unlistedGain)}
                  {" "}
                  {unlistedGain === 1 ? "point" : "points"}, which is inside the model&apos;s
                  own margin. Not worth changing a lineup over.
                </span>
              </>
            ) : (
              <>
                <span className="font-semibold">
                  {isFinal
                    ? "You set the best lineup you had."
                    : "Your lineup is already the best one."}
                </span>{" "}
                <span className="text-ink-muted">
                  {isFinal
                    ? "Nothing on your bench would have scored more than what you are starting."
                    : lockedSlotCount > 0
                      ? "Nobody on your bench who is still to play projects more than a starter you can still change."
                      : "Nothing on your bench projects more than what you are starting."}
                </span>
              </>
            )}
          </p>
        </div>
      ) : (
        <>
          {/* THE HEADLINE, BEFORE THE LIST. A reader deciding whether to open
              Sleeper wants the total first; the moves are how to collect it. */}
          {pointsLeftOnBench !== null && (
            <p className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="ss-display text-[clamp(44px,6vw,72px)] text-ink">
                +{fmtPoints(pointsLeftOnBench)}
                <span className="sr-only"> more points left on the bench</span>
              </span>
              <span className="text-sm leading-relaxed text-ink-muted">
                {isFinal
                  ? `across ${moves.length} ${moves.length === 1 ? "change" : "changes"} you could have made.`
                  : unlistedGain > 0
                    ? `across ${moves.length} ${moves.length === 1 ? "change" : "changes"} below, plus ${fmtPoints(unlistedGain)} in swaps too small to be worth making.`
                    : `across ${moves.length} ${moves.length === 1 ? "change" : "changes"}. Make all of them and your lineup is optimal.`}
              </span>
            </p>
          )}

          <ol className="space-y-4">
            {moves.map((move, index) => {
              const players = compare && !isFinal ? comparablePlayers(move) : null;
              return (
                <li
                  key={`${move.inPlayer.sleeperId}-${move.slotLabel}-${index}`}
                  className="border-t border-line-soft py-4"
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center ss-tag ss-tag-ink h-6 w-6 !p-0"
                    >
                      {index + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      {/* ONE SENTENCE, and it is the whole instruction. The
                          portraits are decorative beside it, so a reader hears
                          the move once rather than hearing two names with no
                          relationship stated between them. */}
                      <p className="text-sm leading-relaxed text-ink">
                        <span className="inline-flex items-center gap-1.5 align-middle">
                          <span aria-hidden="true" className="inline-flex">
                            <PlayerHeadshot sleeperId={move.inPlayer.sleeperId} name="" size={22} />
                          </span>
                          <span className="font-semibold">{move.inPlayer.name}</span>
                        </span>{" "}
                        <ArrowRight
                          aria-hidden="true"
                          className="inline h-3.5 w-3.5 align-middle text-ink-subtle"
                        />{" "}
                        <span className="font-semibold text-accent">{move.slotLabel}</span>
                        <span className="sr-only"> ({move.slotDescription})</span>
                        {move.outPlayer ? (
                          <span className="text-ink-muted">, over {move.outPlayer.name}</span>
                        ) : (
                          <span className="text-ink-muted">, which is empty right now</span>
                        )}
                      </p>

                      {move.requiresRosterMove && (
                        <p className="mt-1 text-xs leading-relaxed text-flare-ink">
                          He is on injured reserve or the taxi squad, so this needs a roster
                          move in Sleeper first.
                        </p>
                      )}

                      {compare && players && (
                        <Link
                          href={whoShouldIStartHref({ ...compare, players, week })}
                          className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-2 hover:text-ink/80 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          Compare in Who Should I Start
                          <span className="sr-only">
                            : {players[0]} and {players[1]}
                          </span>
                        </Link>
                      )}
                    </div>

                    {/* One text node with its unit beside it, not a hidden
                        figure and a hidden sentence. Pointing at "+4.2" says
                        "plus 4.2 points, what this change is worth". */}
                    <p className="shrink-0 text-right">
                      <span className="block ss-fig text-lg font-extrabold text-ink sm:text-xl">
                        +{fmtPoints(move.pointsGained)}
                        <span className="sr-only"> more points from this change</span>
                      </span>
                      <span aria-hidden="true" className="block text-xs uppercase tracking-wide text-ink-subtle">
                        pts
                      </span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink-subtle">
            <Wand2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Reshuffling players between slots is left out. Moving a receiver from WR2 to
              the flex changes nothing, so only players going in and out of the lineup are
              listed.
            </span>
          </p>
        </>
      )}

      {/* Slots neither total could measure. Almost always none. Said out loud
          because the alternative is a gap that quietly does not add up. */}
      {ungradedSlotCount > 0 && (
        <p className="mt-3 text-xs leading-relaxed text-ink-subtle">
          {ungradedSlotCount} of your slots {ungradedSlotCount === 1 ? "holds a player" : "hold players"}{" "}
          we could not match to our player list, so {ungradedSlotCount === 1 ? "it is" : "they are"}{" "}
          left out of both totals above.
        </p>
      )}
      {defenderSlots > 0 && (
        <p className="mt-3 text-xs leading-relaxed text-ink-subtle">
          {defenderSlots} of your slots {defenderSlots === 1 ? "holds a defensive player" : "hold defensive players"}
          {idpEnabled
            ? isFinal
              ? " with no score for this week"
              : " with no projection this week"
            : ". League Pulse does not project defenders yet"}
          , so {defenderSlots === 1 ? "that slot is" : "those slots are"}{" "}
          left out of both totals above.
        </p>
      )}
    </Panel>
  );
}
