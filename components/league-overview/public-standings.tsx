import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";
import { createClient } from "@/lib/supabase/server";
import { loadRosters } from "@/lib/power-pulse/load";
import { leagueHref } from "@/lib/league-links";

/**
 * The standings a signed-out reader sees on the league overview, in place of
 * the power rankings table (lib/league-locked-pages.ts).
 *
 * Sleeper's own record and points for each team, in standings order: wins,
 * then points for. No value, no projection and no model is read, and nothing
 * here can start a compute. Each team links to its roster, which is public.
 */
export async function PublicStandings({
  leagueRowId,
  sleeperLeagueId,
  linkUsername,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  /** The handle a link built here may carry, or null. */
  linkUsername: string | null;
}) {
  const supabase = await createClient();
  const rosters = await loadRosters(supabase, leagueRowId);
  const ranked = [...rosters].sort(
    (a, b) =>
      b.wins - a.wins ||
      b.pointsFor - a.pointsFor ||
      a.sleeperRosterId - b.sleeperRosterId,
  );

  return (
    <Panel
      id="standings"
      headingFocusable
      eyebrow="Standings"
      title="League standings"
      helper="Record and points for, straight from Sleeper."
      bodyClassName="p-0"
    >
      {ranked.length === 0 ? (
        <p className="px-4 py-4 text-sm text-ink-muted sm:px-5">
          No rosters synced yet. Try refreshing in a moment.
        </p>
      ) : (
        <div className="overflow-x-auto ss-scroll">
        <table className="ss-table w-full text-left text-sm">
          <caption className="sr-only">
            League standings, ordered by wins and then points for. {ranked.length} teams.
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Rank
              </th>
              <th scope="col">
                Team
              </th>
              <th scope="col" className="text-right">
                Record
              </th>
              <th scope="col" className="text-right">
                Points for
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((team, index) => (
              <tr key={team.id}>
                <td className="ss-display text-3xl">
                  {index + 1}
                </td>
                <th scope="row" className="min-w-0 font-normal">
                  <Link
                    href={leagueHref(
                      sleeperLeagueId,
                      `/teams/${team.sleeperRosterId}`,
                      linkUsername,
                    )}
                    prefetch={false}
                    className="inline-flex min-h-11 flex-col justify-center font-medium text-ink underline-offset-2 hover:text-ink hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="break-words">{team.teamName}</span>
                    {team.ownerHandle ? (
                      <span className="text-[11px] font-normal text-ink-subtle">
                        @{team.ownerHandle}
                      </span>
                    ) : null}
                  </Link>
                </th>
                <td className="text-right font-mono tabular-nums text-ink">
                  {`${team.wins}-${team.losses}${team.ties ? `-${team.ties}` : ""}`}
                </td>
                <td className="text-right font-mono tabular-nums text-ink">
                  {team.pointsFor.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </Panel>
  );
}
