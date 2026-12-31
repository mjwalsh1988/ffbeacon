import { memoTtl } from "@/lib/memo-ttl";
import { rankedCutoffIso } from "@/lib/player-indexing";
import { POSITIONS, positionNoun, type Position } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

export type DirectoryPlayer = { slug: string; name: string; team: string | null };
export type DirectoryGroup = { position: Position; heading: string; players: DirectoryPlayer[] };

type EmbeddedPlayer = {
  slug: string | null;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  team: string | null;
};

/** One entry per player, under position headings, in name order. */
export function groupDirectory(rows: ReadonlyArray<{ players: unknown }>): DirectoryGroup[] {
  const bySlug = new Map<string, DirectoryPlayer & { position: string }>();
  for (const row of rows) {
    // A to-one embed arrives as an object or a one-item array.
    const p = (Array.isArray(row.players) ? row.players[0] : row.players) as EmbeddedPlayer | null;
    if (!p?.slug || !p.position) continue;
    const name = p.full_name ?? [p.first_name, p.last_name].filter(Boolean).join(" ");
    if (name) bySlug.set(p.slug, { slug: p.slug, name, team: p.team, position: p.position });
  }
  const all = [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
  return POSITIONS.map((position) => {
    const noun = positionNoun(position, "plural");
    return {
      position,
      heading: noun.charAt(0).toUpperCase() + noun.slice(1),
      players: all.filter((p) => p.position === position).map(({ slug, name, team }) => ({ slug, name, team })),
    };
  }).filter((group) => group.players.length > 0);
}

const TTL_MS = 60 * 60 * 1000;

/** Every ranked player, grouped by position. Throws when a page cannot be read. */
export function loadPlayerDirectory(): Promise<DirectoryGroup[]> {
  return memoTtl("ref:player-directory", TTL_MS, async () => {
    const supabase = createAdminClient();
    const cutoff = rankedCutoffIso();
    const rows = await fetchAllRows("[players] directory", (from, to) =>
      supabase
        .from("rankings")
        .select("player_id, players!inner(slug, full_name, first_name, last_name, position, team)")
        .gte("generated_at", cutoff)
        .in("players.position", [...POSITIONS])
        .order("id", { ascending: true })
        .range(from, to),
    );
    return groupDirectory(rows as unknown as Array<{ players: unknown }>);
  });
}
