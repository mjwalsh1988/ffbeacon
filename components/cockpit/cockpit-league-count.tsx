import type { MemberLeagues } from "@/lib/cockpit/member-leagues";
import { leagueCountLineFor } from "@/lib/cockpit/member-home";

/**
 * The line under the cockpit home's h1: how many leagues this season, once the
 * league list is known (CK-T132).
 *
 * It reads the SAME promise the league list reads, so the page makes one
 * Sleeper request, not two. Async, so it is mounted inside Suspense with an
 * empty fallback and the h1 never waits on Sleeper.
 *
 * Nothing is rendered when there is no count to give: nothing saved, a failed
 * lookup, or a load that threw. A failure is never counted as zero leagues.
 */
export async function CockpitLeagueCount({
  data,
}: {
  data: Promise<MemberLeagues | null>;
}) {
  let line: string | null = null;
  try {
    line = leagueCountLineFor(await data);
  } catch {
    line = null;
  }
  return line ? <p>{line}</p> : null;
}
