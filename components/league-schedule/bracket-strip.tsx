import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { FinalStandings } from "@/lib/league-schedule/final-standings";
import { leagueHref } from "@/lib/league-links";
import { ordinal } from "./format";

/**
 * The overview's way into the bracket, from the start of the playoffs on. One link whose
 * hit area covers the whole strip. Server component.
 */
export function BracketStrip({
  standings,
  ownRosterId,
  sleeperLeagueId,
  linkUsername,
}: {
  standings: FinalStandings;
  ownRosterId: number | null;
  sleeperLeagueId: string;
  linkUsername: string | null;
}) {
  const contenders = standings.rows.filter((r) => !r.locked && r.best === 1).length;
  const own = standings.rows.find((r) => r.id === ownRosterId);
  const running = standings.state === "in_progress";
  const over = standings.state === "final";
  const title =
    contenders === 0
      ? "The title is decided."
      : `${contenders} ${contenders === 1 ? "team" : "teams"} can still win the title.`;
  const yours = !own
    ? null
    : own.locked
      ? `Your team ${over ? "finished" : "is locked into"} ${ordinal(own.best)}.`
      : `Your team can finish ${ordinal(own.best)} to ${ordinal(own.worst)}.`;
  const gap = own && !own.locked && own.places.length < own.worst - own.best + 1;
  // A bracket with missing results says nothing about who can still win, and
  // one that cannot be shown says why.
  const line =
    running || over
      ? [title, yours, gap ? "Not every place in between is possible." : null]
          .filter(Boolean)
          .join(" ")
      : standings.state === "no_bracket"
        ? standings.notes[0]
        : "Open the bracket view for the playoff games.";

  // The focus outline is inside the strip: the band's focus color is lamp,
  // which does not show on the day paper around it.
  return (
    <section
      aria-labelledby="bracket-strip-title"
      className="band relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-5 hover:bg-wash sm:p-6"
    >
      <div className="min-w-0">
        <p className="ss-kicker">{running ? "Playoffs under way" : "Playoffs"}</p>
        <h2 id="bracket-strip-title" className="ss-display mt-2 text-[32px] text-ink sm:text-[44px]">
          <Link
            href={leagueHref(sleeperLeagueId, "/matchups?view=bracket", linkUsername)}
            className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-3 focus-visible:after:outline-focus focus-visible:after:[outline-offset:-6px]"
          >
            See the playoff bracket
          </Link>
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{line}</p>
      </div>
      <ArrowRight aria-hidden="true" className="h-8 w-8 shrink-0 text-accent sm:h-12 sm:w-12" />
    </section>
  );
}
