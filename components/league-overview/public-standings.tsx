import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";
import { createClient } from "@/lib/supabase/server";
import { loadRosters } from "@/lib/power-pulse/load";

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
  const carry = linkUsername ? `?username=${encodeURIComponent(linkUsername)}` : "";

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
        <table className="w-full text-left text-sm">
          <caption className="sr-only">
            League standings, ordered by wins and then points for. {ranked.length} teams.
          </caption>
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-wider text-ink-subtle">
              <th scope="col" className="px-4 py-2 font-medium sm:px-5">
                Rank
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Team
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Record
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">
                Points for
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ranked.map((team, index) => (
              <tr key={team.id}>
                <td className="px-4 py-3 font-mono tabular-nums text-ink-subtle sm:px-5">
                  {index + 1}
                </td>
                <th scope="row" className="min-w-0 px-2 py-1 font-normal">
                  <Link
                    href={`/leagues/${sleeperLeagueId}/teams/${team.sleeperRosterId}${carry}`}
                    prefetch={false}
                    className="inline-flex min-h-11 flex-col justify-center rounded-sm font-medium text-ink underline-offset-2 hover:text-brand-cyan hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
                  >
                    <span className="break-words">{team.teamName}</span>
                    {team.ownerHandle ? (
                      <span className="text-[11px] font-normal text-ink-subtle">
                        @{team.ownerHandle}
                      </span>
                    ) : null}
                  </Link>
                </th>
                <td className="px-2 py-3 text-right font-mono tabular-nums text-ink">
                  {`${team.wins}-${team.losses}${team.ties ? `-${team.ties}` : ""}`}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-ink sm:px-5">
                  {team.pointsFor.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
