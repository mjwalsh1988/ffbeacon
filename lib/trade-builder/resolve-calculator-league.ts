import "server-only";

import { isSleeperLeagueId, loadCurrentLeague } from "@/lib/cockpit/current-league";
import { isLookupUsername } from "@/lib/lookup-username";
import { createClient } from "@/lib/supabase/server";
import { loadCalculatorLeague, type CalculatorLeague } from "./load-calculator-league";

/**
 * Which face the trade calculator shows: a stored league, or open mode with the
 * league picker. Stored rows only, so ZERO Sleeper requests.
 *
 * The address is a stranger's input. `league` and `user` must be digits and
 * `username` must look like a Sleeper name, or each is ignored. `user` only
 * preselects which team is the reader's, so nothing private depends on it.
 * `league=none` is the reader asking for no league. `sync=failed` only adds a
 * line saying the stored rosters may be old.
 */

export type CalculatorLeagueParams = {
  league?: string | string[];
  username?: string | string[];
  user?: string | string[];
  sync?: string | string[];
};

export type CalculatorLeagueView =
  | { mode: "open"; picker: { initialUsername: string | null; notice: string | null } }
  | {
      mode: "league";
      league: CalculatorLeague;
      username: string | null;
      signedIn: boolean;
      noLeagueHref: string;
      staleRosters: boolean;
    };

const NO_LEAGUE_HREF = "/tools/trade-calculator?league=none";
const NOT_STORED_NOTICE =
  "That league is not loaded yet. Enter a Sleeper username and choose it to load it.";
const FAILED_NOTICE = "That league could not be read. Try again in a moment.";

/** A repeated parameter arrives as an array and is ignored, like any other junk. */
const digits = (value: unknown) => (isSleeperLeagueId(value) ? value : null);

export async function resolveCalculatorLeague(
  params: CalculatorLeagueParams,
  reader: { userId: string | null; savedUsername?: string | null },
): Promise<CalculatorLeagueView> {
  const named =
    typeof params.username === "string" && isLookupUsername(params.username)
      ? params.username
      : null;
  const username = named ?? reader.savedUsername ?? null;
  const open = (notice: string | null): CalculatorLeagueView => ({
    mode: "open",
    picker: { initialUsername: username, notice },
  });

  if (params.league === "none") return open(null);

  let leagueId = digits(params.league);
  if (!leagueId && reader.userId) {
    leagueId = (await loadCurrentLeague(await createClient()))?.sleeperLeagueId ?? null;
  }
  if (!leagueId) return open(null);

  let league: CalculatorLeague | null;
  try {
    league = await loadCalculatorLeague(leagueId, {
      username: named,
      sleeperUserId: digits(params.user),
      userId: reader.userId,
    });
  } catch (err) {
    console.error("[trade-calculator] league read failed", err);
    return open(FAILED_NOTICE);
  }
  if (!league) return open(NOT_STORED_NOTICE);

  return {
    mode: "league",
    league,
    username,
    signedIn: reader.userId !== null,
    noLeagueHref: NO_LEAGUE_HREF,
    staleRosters: params.sync === "failed",
  };
}
