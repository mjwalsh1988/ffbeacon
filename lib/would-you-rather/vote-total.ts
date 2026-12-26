/**
 * The masthead's "Votes cast, site and Discord" figure. The same for every
 * visitor, so it is held for a few minutes. A failed read throws inside the
 * memo, which drops the entry: a failure is never cached as zero.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { memoTtl } from "@/lib/memo-ttl";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { sumDiscordVotes } from "./discord";

type Client = SupabaseClient<Database>;

const TTL_MS = 5 * 60 * 1000;

function siteVotes(admin: Client): Promise<number> {
  return memoTtl("wyr:votes:site", TTL_MS, async () => {
    const { count, error } = await admin.from("would_you_rather_votes").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return count ?? 0;
  });
}

/*
 * Discord votes are not rows in would_you_rather_votes (nobody's identity is
 * attached to most of them); they are the per-trade discord_votes_a and
 * discord_votes_b totals, recomputed from the polls. Only trades that have
 * been polled carry any, so this reads a small paged set.
 */
function discordVotes(admin: Client): Promise<number> {
  return memoTtl("wyr:votes:discord", TTL_MS, async () => {
    const polled = await fetchAllRows("wyr discord vote totals", (from, to) =>
      admin
        .from("would_you_rather_trades")
        .select("discord_votes_a, discord_votes_b")
        .or("discord_votes_a.gt.0,discord_votes_b.gt.0")
        .order("id", { ascending: true })
        .range(from, to),
    );
    return sumDiscordVotes(polled);
  });
}

/**
 * Null when the site count cannot be read. A failed Discord read leaves the
 * site count to stand on its own.
 */
export async function loadVoteTotal(admin: Client): Promise<number | null> {
  const logged = (err: unknown) => {
    console.error("[would-you-rather] vote total failed", err);
    return null;
  };
  const [site, discord] = await Promise.all([siteVotes(admin).catch(logged), discordVotes(admin).catch(logged)]);
  return site === null ? null : site + (discord ?? 0);
}
