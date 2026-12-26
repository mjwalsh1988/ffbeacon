/**
 * One player, every league you are in.
 *
 * This is the question a manager in eight rooms actually has on Sunday morning,
 * and the one no waiver page can answer: he is free in three of them, he would
 * start in two, and the right bid is different in each because the rosters are
 * different. Answering it eight times by hand is why people skip claims they
 * should have made.
 *
 * We already know which leagues he is free in (lib/free-agent-finder.ts answers
 * that from stored rosters without touching Sleeper). This runs the full
 * league-mode calculation for each league where he is actually gettable, and
 * reports the rest honestly rather than pretending we checked them.
 *
 * READ ONLY. Nothing here writes or syncs; the action that calls this
 * (runAllLeagueBids) refreshes any held league past the 60-minute cache first,
 * through lib/league-on-demand-sync.ts refreshStaleLeagues.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { pickOwnRoster } from "@/lib/league-viewer";
import { calculateLeagueFaab } from "./league-faab";
import type { FaabSettings, MultiLeagueRow, NeedLevel } from "./types";

type ServiceClient = SupabaseClient<Database>;

/**
 * Ceiling on how many leagues one run will price.
 *
 * Each league costs a full projection pass plus two season simulations, so this
 * is a real budget rather than a formality. Leagues past the cap are reported
 * as unchecked, never silently dropped: "we did not look" and "he is not
 * available" must never look the same in the output.
 */
export const MAX_PRICED_LEAGUES = 10;

export type MultiLeagueInput = {
  /** False when the leagues belong to an account the reader looked up. Wording only. */
  ownTeam?: boolean;
  /** Sleeper league ids to consider, in the reader's own order. */
  sleeperLeagueIds: string[];
  sleeperUserId: string;
  candidateSleeperId: string;
  needLevel: NeedLevel;
  /** Stands in for leagues that publish no FAAB budget through Sleeper. */
  fallbackBudget?: number | null;
  /** The reader's resolved value source, passed to every league priced. */
  sourceSlug?: string | null;
  settings: FaabSettings;
};

export type MultiLeagueOutcome = {
  rows: MultiLeagueRow[];
  /** Leagues we ran out of budget for. */
  notChecked: number;
};

export async function calculateAcrossLeagues(
  supabase: ServiceClient,
  input: MultiLeagueInput,
): Promise<MultiLeagueOutcome> {
  const wanted = input.sleeperLeagueIds.slice(0, MAX_PRICED_LEAGUES);
  const notChecked = Math.max(0, input.sleeperLeagueIds.length - wanted.length);
  if (wanted.length === 0) return { rows: [], notChecked };

  const { data: leagueRows, error: leaguesError } = await supabase
    .from("leagues")
    .select("id, sleeper_league_id, name")
    .in("sleeper_league_id", wanted);
  // A failed read is not a list of leagues we hold nothing for.
  if (leaguesError) throw new Error(`faab leagues read failed: ${leaguesError.message}`);

  const bySleeperId = new Map(
    (leagueRows ?? []).map((l) => [
      l.sleeper_league_id,
      { rowId: l.id, name: l.name ?? "Untitled league" },
    ]),
  );

  const rows: MultiLeagueRow[] = [];

  for (const sleeperLeagueId of wanted) {
    const league = bySleeperId.get(sleeperLeagueId);
    if (!league) {
      rows.push({
        sleeperLeagueId,
        leagueName: sleeperLeagueId,
        status: "unsynced",
        report: null,
        rosteredBy: null,
        message:
          "We hold nothing for this league yet. Pick it in the league box above and we will sync it.",
      });
      continue;
    }

    // One league that cannot be read must not throw away the finished ones.
    try {
      rows.push(await priceLeague(supabase, input, sleeperLeagueId, league));
    } catch (error) {
      console.error("[faab] league could not be priced", sleeperLeagueId, error);
      rows.push({
        sleeperLeagueId,
        leagueName: league.name,
        status: "error",
        unread: true,
        report: null,
        rosteredBy: null,
        message: "We could not read this league just now. Try again in a moment.",
      });
    }
  }

  // Answerable leagues first, biggest upgrade at the top, so the reader's eye
  // lands on the claim actually worth making.
  rows.sort((a, b) => {
    const rank = (r: MultiLeagueRow) =>
      r.status === "ok" ? 0 : r.status === "rostered" ? 1 : 2;
    const byStatus = rank(a) - rank(b);
    if (byStatus !== 0) return byStatus;
    const aGain = a.report?.marginal?.netPointsPerWeek ?? -1;
    const bGain = b.report?.marginal?.netPointsPerWeek ?? -1;
    if (aGain !== bGain) return bGain - aGain;
    return a.leagueName.localeCompare(b.leagueName, undefined, { sensitivity: "base" });
  });

  return { rows, notChecked };
}

/** One league we hold, priced for the reader's own roster in it. Throws on a failed read. */
async function priceLeague(
  supabase: ServiceClient,
  input: MultiLeagueInput,
  sleeperLeagueId: string,
  league: { rowId: string; name: string },
): Promise<MultiLeagueRow> {
  const unpriced = { sleeperLeagueId, leagueName: league.name, report: null, rosteredBy: null };

  // Which roster is theirs here. A league they are not actually in cannot be
  // priced, and guessing a roster would produce a confident wrong answer.
  const { data: rosterRows, error: rostersError } = await supabase
    .from("rosters")
    .select("sleeper_roster_id, owner_user_id, co_owners")
    .eq("league_id", league.rowId);
  if (rostersError) throw new Error(`faab league rosters read failed: ${rostersError.message}`);

  const ownRoster = pickOwnRoster(rosterRows ?? [], input.sleeperUserId);
  if (!ownRoster) {
    return {
      ...unpriced,
      status: "error",
      message: `We could not find ${input.ownTeam === false ? "that" : "your"} team in this league.`,
    };
  }

  const outcome = await calculateLeagueFaab(supabase, {
    ownTeam: input.ownTeam,
    leagueRowId: league.rowId,
    sleeperRosterId: Number(ownRoster.sleeper_roster_id),
    candidateSleeperId: input.candidateSleeperId,
    needLevel: input.needLevel,
    fallbackBudget: input.fallbackBudget ?? null,
    sourceSlug: input.sourceSlug ?? null,
    settings: input.settings,
    skipRostered: true,
  });

  if (!outcome.ok) {
    return outcome.rosteredBy === undefined
      ? { ...unpriced, status: "error", message: outcome.error }
      : { ...unpriced, status: "rostered", rosteredBy: outcome.rosteredBy, message: null };
  }

  return { ...unpriced, status: "ok", report: outcome.report, message: null };
}
