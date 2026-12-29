import Link from "next/link";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { BracketGame as Game, BracketGameStatus, BracketSlot } from "@/lib/league-schedule/bracket";
import { leagueHref } from "@/lib/league-links";
import { ownerLine } from "@/lib/team-label";
import { CHIP, fmtPoints } from "./format";

/**
 * One game of a playoff bracket: the heading, both teams with their points, the
 * status in words and where each side goes. Server component.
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
}: {
  game: Game;
  sleeperLeagueId: string;
  linkUsername: string | null;
  /** The reader's own roster, or null. */
  ownRosterId: number | null;
}) {
  const [first, second] = game.slots;
  const title = `Game ${game.number}: ${first.team?.teamName ?? first.placeholder} vs ${second.team?.teamName ?? second.placeholder}`;

  return (
    <article className="w-full border border-line px-3 py-2">
      <h4 className="text-sm font-bold text-ink">
        {game.matchup ? (
          <Link
            href={leagueHref(
              sleeperLeagueId,
              `/matchups/${game.matchup.week}/${game.matchup.rosterId}`,
              linkUsername,
            )}
            className="inline-block py-3 leading-5 underline underline-offset-2"
          >
            {title}
          </Link>
        ) : (
          <span className="inline-block py-3 leading-5">{title}</span>
        )}
      </h4>
      <p className="flex flex-wrap items-center gap-2">
        {game.label && <span className={CHIP}>{game.label}</span>}
        <span className={CHIP}>{STATUS[game.status]}</span>
      </p>
      <ul role="list" className="mt-2">
        {game.slots.map((slot, index) => (
          <li key={slot.team?.rosterId ?? `slot-${index}`}>
            <TeamRow
              slot={slot}
              status={game.status}
              own={slot.team?.rosterId === ownRosterId}
              tag={slot.team && slot.team.rosterId === game.advancing ? game.advancingTag : null}
            />
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">{game.sentence}</p>
    </article>
  );
}

function TeamRow({
  slot,
  status,
  own,
  tag,
}: {
  slot: BracketSlot;
  status: BracketGameStatus;
  own: boolean;
  /** What advancing meant, on the advancing team's row only. */
  tag: string | null;
}) {
  const { team } = slot;
  if (!team) {
    return <p className="border-t border-line-soft py-2 text-sm text-ink-muted">{slot.placeholder}</p>;
  }
  const owner = ownerLine(team.teamName, team.ownerHandle);
  const missing = status === "final" ? "Score not available" : "Not played yet";

  return (
    // The points drop to their own line when a column is too narrow for both.
    <div
      className={`flex flex-wrap items-start gap-x-2 gap-y-1 border-t border-line-soft px-2 py-2 ${own ? "ss-row-mine" : ""}`}
    >
      {/* The name follows, so the picture is not read a second time. */}
      <span aria-hidden="true" className="shrink-0">
        <SleeperAvatar avatarId={team.avatarId} title={team.teamName} size={28} />
      </span>
      <div className="min-w-[7rem] flex-1">
        <p className="break-words text-sm font-semibold text-ink">{team.teamName}</p>
        {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
        {tag && <p className="mt-1"><span className={CHIP}>{tag}</span></p>}
        {own && <p className="mt-1"><span className={CHIP}>Your team</span></p>}
      </div>
      <div className="ml-auto shrink-0 text-right font-mono text-xs tabular-nums text-ink">
        {slot.weeks.length === 1 ? (
          slot.total === null ? (
            <p className="text-ink-muted">{missing}</p>
          ) : (
            <p className="text-lg font-bold">{`${fmtPoints(slot.total)} points`}</p>
          )
        ) : (
          <>
            {slot.weeks.map((w) => (
              <p key={w.week} className="text-ink-muted">
                {w.points === null
                  ? `Week ${w.week}: ${missing.toLowerCase()}`
                  : `Week ${w.week}: ${fmtPoints(w.points)}`}
              </p>
            ))}
            {slot.total !== null && (
              <p className="text-sm font-bold">
                {`${slot.weeks.every((w) => w.points !== null) ? "Total" : "So far"}: ${fmtPoints(slot.total)} points`}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
