/**
 * The players with any of these full names, spelled the way players.search_name
 * is: lowercase letters and digits, single spaces. A generational suffix may be
 * missing. Null when the read failed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readTwice } from "./read-twice";

export interface NamedPlayer {
  id: string;
  full_name: string | null;
  status: string | null;
  team: string | null;
  position: string | null;
}

const SUFFIXES = ["", " jr", " sr", " ii", " iii", " iv", " v"];
const CHUNK = 150;

export async function playersNamed(
  admin: SupabaseClient<Database>,
  names: readonly string[],
): Promise<NamedPlayer[] | null> {
  const keys = [...new Set(names)].flatMap((name) => SUFFIXES.map((suffix) => name + suffix));
  const out: NamedPlayer[] = [];
  for (let i = 0; i < keys.length; i += CHUNK) {
    const rows = await readTwice(admin, "players by full name", () =>
      admin
        .from("players")
        .select("id, full_name, status, team, position")
        .in("search_name", keys.slice(i, i + CHUNK))
        .order("id", { ascending: true })
        .limit(1000),
    );
    if (!rows) return null;
    out.push(...rows);
  }
  return out;
}
