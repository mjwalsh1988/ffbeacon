/**
 * The top three, as ruled rows.
 *
 * Each row is one leader: the rank in the display face (first place takes the
 * one lamp mark), a square photo, the player with position and team, who
 * rostered them, and the points on the right. The rank is a word in the
 * accessible text ("1st place"), so nothing depends on the layout. The rows
 * stack the same way on a phone, with the figures kept on the right.
 *
 * An ordered list in rank order, so a screen reader hears first, second, third.
 */

import type { SeasonPosition } from "@/lib/season-pulse/types";
import { PlayerHeadshot } from "@/components/player-headshot";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import type { LeaderboardTeam, PlayerLeader } from "@/lib/league-leaderboards/types";
import { OwnerTag, PosChip, pts } from "./bits";
import { PlayerLink } from "./leader-row";

const PLACE: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd" };

export function Podium({
  leaders,
  teams,
  viewerRosterId,
  label,
}: {
  leaders: PlayerLeader[];
  teams: Record<number, LeaderboardTeam>;
  viewerRosterId: number | null;
  /** What the three lead, e.g. "Season points leaders". */
  label: string;
}) {
  const top = leaders.slice(0, 3);
  if (top.length === 0) return null;
  return (
    <ol role="list" aria-label={label} className="ss-rule-section">
      {top.map((leader, i) => {
        const owner = leader.currentRosterId !== null ? (teams[leader.currentRosterId] ?? null) : null;
        const first = i === 0;
        const photo = first ? 72 : 56;
        return (
          <li
            key={leader.player.sleeperId}
            className="flex items-center gap-3 border-b border-line py-3 sm:gap-5"
          >
            <span className="w-14 shrink-0 text-center sm:w-20">
              <span
                className={`ss-display text-[34px] sm:text-[44px] ${first ? "ss-mark" : ""}`}
              >
                {PLACE[leader.rank] ?? `${leader.rank}th`}
                <span className="sr-only"> place</span>
              </span>
            </span>

            <div className="shrink-0">
              {leader.player.position === "DEF" ? (
                <span
                  className="flex items-center justify-center bg-wash"
                  style={{ width: photo, height: photo }}
                >
                  <NflTeamLogo team={leader.player.nflTeam} size={Math.round(photo * 0.7)} />
                </span>
              ) : (
                <PlayerHeadshot
                  sleeperId={leader.player.sleeperId}
                  name=""
                  size={photo}
                  className="!bg-wash"
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <PlayerLink player={leader.player} />
              <div className="pointer-events-none -mt-1.5 flex flex-wrap items-center gap-1.5">
                <PosChip position={leader.player.position as SeasonPosition} />
                {leader.player.nflTeam && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-ink-subtle">
                    <NflTeamLogo team={leader.player.nflTeam} size={14} />
                    {leader.player.nflTeam}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex">
                <OwnerTag team={owner} viewerRosterId={viewerRosterId} prefix="rostered by" />
              </div>
            </div>

            <div className="shrink-0 text-right">
              <p
                className={`ss-fig font-bold leading-none ${first ? "text-3xl sm:text-4xl" : "text-2xl"} text-ink`}
              >
                {pts(leader.points)}
                <span className="sr-only"> points</span>
              </p>
              <p className="mt-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-ink-subtle">
                {leader.perGame !== null ? `${pts(leader.perGame)} per game` : "No games played"}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
