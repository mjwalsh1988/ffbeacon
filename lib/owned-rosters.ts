/**
 * The stored rosters that are one Sleeper account's, as owner or co-owner.
 *
 * Two reads, one per column, merged by roster id. Two and not one `.or()`,
 * because the quoting of a JSON value inside `or()` is easy to get wrong.
 * `co_owners` is jsonb, so `contains` is handed a JSON string: a JS array
 * becomes a Postgres array literal, which PostgREST rejects.
 *
 * A failed page throws. It is never read as "owns nothing".
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { pickOwnRoster } from "@/lib/league-viewer";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/** The columns every result carries, whatever else the caller asks for. */
export type OwnedRosterRow = {
  id: string;
  league_id: string;
  sleeper_roster_id: number;
  owner_user_id: string | null;
  co_owners: unknown;
};

const BASE_COLUMNS = "id, league_id, sleeper_roster_id, owner_user_id, co_owners";

/** One roster per league, chosen by pickOwnRoster. */
export async function fetchOwnedRosters<Extra extends object = object>(
  supabase: AnySupabase,
  {
    sleeperUserId,
    leagueRowIds,
    columns,
    label,
  }: {
    sleeperUserId: string;
    /** `leagues.id` values to stay within. Omit for every stored league. */
    leagueRowIds?: readonly string[];
    /** Extra `rosters` columns, comma separated. Name them in `Extra`. */
    columns?: string;
    label: string;
  },
): Promise<(OwnedRosterRow & Extra)[]> {
  if (!sleeperUserId) return [];
  type Row = OwnedRosterRow & Extra;
  type Page = PromiseLike<{ data: Row[] | null; error: { message: string } | null }>;
  const select: string = columns ? `${BASE_COLUMNS}, ${columns}` : BASE_COLUMNS;

  const read = (mode: "owner" | "co-owner"): Promise<Row[]> => {
    const page = (chunk: string[] | null, from: number, to: number): Page => {
      const all = (supabase as SupabaseClient<Database>).from("rosters").select(select);
      const mine =
        mode === "owner"
          ? all.eq("owner_user_id", sleeperUserId)
          : all.contains("co_owners", JSON.stringify([sleeperUserId]));
      return (chunk ? mine.in("league_id", chunk) : mine)
        .order("id", { ascending: true })
        .range(from, to) as unknown as Page;
    };
    const name = `${label} (${mode})`;
    return leagueRowIds
      ? fetchAllRowsInChunks(name, leagueRowIds, (chunk, from, to) => page(chunk, from, to))
      : fetchAllRows(name, (from, to) => page(null, from, to));
  };

  const [owned, shared] = await Promise.all([read("owner"), read("co-owner")]);

  const byId = new Map([...owned, ...shared].map((r) => [r.id, r]));
  const byLeague = new Map<string, Row[]>();
  for (const row of byId.values()) {
    const list = byLeague.get(row.league_id);
    if (list) list.push(row);
    else byLeague.set(row.league_id, [row]);
  }
  return [...byLeague.values()].flatMap((rows) => pickOwnRoster(rows, sleeperUserId) ?? []);
}
