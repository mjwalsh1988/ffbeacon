import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { ownerLine } from "@/lib/team-label";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { LeagueReadiness } from "@/lib/league-readiness";
import { describeReadinessGap } from "@/lib/league-readiness";

export type PreDraftTeam = {
  rosterRowId: string;
  sleeperRosterId: number;
  teamName: string;
  ownerHandle: string | null;
  ownerAvatarId: string | null;
};

/**
 * What a league sees before it has drafted.
 *
 * The alternative was what this replaces: a full Power Pulse table where every
 * team scored 1, every playoff chance read 0%, and the order was whatever the
 * tie-break happened to produce. That looks like a broken feature rather than
 * an empty one, and readers reasonably assumed the numbers meant something.
 *
 * So the numbers are gone and the teams stay. Seeing the twelve managers who
 * will be in the room is still worth the visit, and it makes the state read as
 * "waiting" rather than "failed".
 */
export function PreDraftNotice({
  readiness,
  teams,
  season,
  variant = "full",
  draftRoomHref,
}: {
  readiness: LeagueReadiness;
  teams: PreDraftTeam[];
  season: number | string | null;
  /**
   * `full` is the Power Pulse tab, where this is the whole page.
   * `inline` sits above the overview's team list, where the list itself is
   * still rendered by the caller.
   */
  variant?: "full" | "inline";
  /**
   * The league's Draft page. Passed only while the Draft job is showing
   * (components/league-shell/draft-room-href.ts). Without it there is no link
   * and no drafting status.
   */
  draftRoomHref?: string | null;
}) {
  const gap = describeReadinessGap(readiness);
  const drafting = (readiness.status ?? "").toLowerCase() === "drafting";
  const heading =
    variant === "full"
      ? "Power Pulse starts after your draft"
      : "No meaningful order yet";

  return (
    <div
      className={
        variant === "full"
          ? "border-t-[3px] border-line pt-4"
          : "border-t-[3px] border-line pt-4"
      }
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center text-ink"
        >
          <CalendarClock className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="ss-display text-[28px] text-ink sm:text-[32px]">
            {heading}
          </h2>
          {draftRoomHref && drafting && (
            <p className="mt-3 text-sm font-medium text-ink">Drafting now</p>
          )}
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {gap} Power Pulse needs a real lineup and a real schedule, so there
            is nothing to rank yet.
          </p>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {variant === "full"
              ? `Once your ${season ?? ""} draft wraps and the schedule posts, every team gets a score, projected record, and playoff odds.`
              : "The teams below are listed for reference. The order is not a ranking."}
          </p>
          {draftRoomHref && (
            <p className="mt-3">
              <Link
                href={draftRoomHref}
                className="ss-link inline-flex min-h-11 min-w-11 items-center"
              >
                Open the draft room
              </Link>
            </p>
          )}
        </div>
      </div>

      {variant === "full" && teams.length > 0 && (
        <section aria-labelledby="pre-draft-teams" className="mt-6">
          <h3
            id="pre-draft-teams"
            className="ss-kicker"
          >
            In this league
          </h3>
          <ul
            role="list"
            className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {teams.map((team) => (
              <li
                key={team.rosterRowId}
                className="flex items-center gap-3 border-b border-line-soft py-3.5"
              >
                <SleeperAvatar
                  avatarId={team.ownerAvatarId}
                  initial={team.teamName.charAt(0)}
                  title={team.teamName}
                  size={32}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">
                    {team.teamName}
                  </span>
                  {ownerLine(team.teamName, team.ownerHandle) && (
                    <span className="block truncate text-[11px] text-ink-subtle">
                      {ownerLine(team.teamName, team.ownerHandle)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-subtle">
            Listed in roster order, which is the order Sleeper assigned. It is
            not a ranking.
          </p>
        </section>
      )}
    </div>
  );
}
