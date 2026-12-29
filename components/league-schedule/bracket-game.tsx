import { Trophy } from "lucide-react";
import Link from "next/link";
import type { BracketGame as Game, BracketGameStatus } from "@/lib/league-schedule/bracket";
import { leagueHref } from "@/lib/league-links";
import type { GameContext } from "./bracket-shared";
import { BracketTeamRow } from "./bracket-team-row";

/**
 * One game of a playoff bracket: the heading, both teams with their points, the
 * status in words and where each side goes. The championship game is a band
 * with a lamp border and its name in display type. Server component.
 */

const STATUS: Record<BracketGameStatus, string> = {
  not_played: "Not played yet",
  in_progress: "In progress",
  final_pending: "Final pending",
  final: "Final",
};

export function BracketGame({
  game,
  sleeperLeagueId,
  linkUsername,
  ownRosterId,
  seeds,
  toilet,
}: { game: Game } & GameContext) {
  const [first, second] = game.slots;
  const titleGame = game.label === "Championship";
  const title = (
    <>
      {`Game ${game.number}`}
      <span className="sr-only">
        {`: ${first.team?.teamName ?? first.placeholder} vs ${second.team?.teamName ?? second.placeholder}`}
      </span>
    </>
  );

  return (
    <article
      className={titleGame ? "band w-full border-2 border-t-6 border-lamp p-4" : "w-full bg-wash p-3"}
    >
      {titleGame && (
        <p className="ss-display flex items-center gap-2 break-words text-2xl text-ink">
          <Trophy aria-hidden="true" className="h-5 w-5 shrink-0" />
          {game.label}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm text-ink">
          {game.matchup ? (
            <Link
              href={leagueHref(
                sleeperLeagueId,
                `/matchups/${game.matchup.week}/${game.matchup.rosterId}`,
                linkUsername,
              )}
              className="inline-flex min-h-11 items-center font-bold underline underline-offset-2"
            >
              {title}
            </Link>
          ) : (
            <span className="inline-flex min-h-11 items-center font-bold">{title}</span>
          )}
        </h4>
        <p className="flex flex-wrap gap-1.5">
          {game.label && !titleGame && <span className="ss-tag">{game.label}</span>}
          <span className={game.status === "final" ? "ss-tag" : "ss-tag ss-tag-dashed"}>
            {STATUS[game.status]}
          </span>
        </p>
      </div>
      <ul role="list" className="mt-2 space-y-1">
        {game.slots.map((slot, index) => (
          <li key={slot.team?.rosterId ?? `slot-${index}`}>
            <BracketTeamRow
              slot={slot}
              status={game.status}
              own={slot.team?.rosterId === ownRosterId}
              seed={slot.team ? (seeds.get(slot.team.rosterId) ?? null) : null}
              tag={slot.team && slot.team.rosterId === game.advancing ? game.advancingTag : null}
              titleGame={titleGame}
              toilet={toilet}
            />
          </li>
        ))}
      </ul>
      <p className="mt-2 border-t border-line-soft pt-2 text-xs leading-relaxed text-ink-muted">
        {game.sentence}
      </p>
    </article>
  );
}
