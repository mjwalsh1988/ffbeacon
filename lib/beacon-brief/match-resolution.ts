/**
 * The Beacon Brief reference-match resolution.
 *
 * Called from the admin Moderation action when the admin resolves a
 * player_match / team_match row: it writes the chosen real player_id / team_id
 * into article_players / article_teams for that article and closes the row, or
 * dismisses the row with no link. Mirrors the approveDeletion / rejectDeletion
 * shape (throws on error; the action wraps it into an ActionResult).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { linkRelayReference } from "@/lib/relays/write";
import { clearBriefArticleCache } from "./article-cache";

type Admin = SupabaseClient<Database>;

/** Link the chosen player/team to the article, then close the moderation row. */
export async function resolveReferenceMatch(
  admin: Admin,
  moderationId: string,
  chosenId: string,
  resolvedBy: string,
): Promise<void> {
  if (!chosenId) throw new Error("Choose a player or team first.");

  const { data: mod } = await admin
    .from("beacon_brief_moderation")
    .select("id, type, status, article_id, ingestion_id, detail")
    .eq("id", moderationId)
    .maybeSingle();
  if (!mod || mod.status !== "pending")
    throw new Error("This item is no longer pending.");
  if (mod.type !== "player_match" && mod.type !== "team_match")
    throw new Error("This item is not a reference match.");
  // Why the name was held stays on the settled row, so it can be counted later.
  const held = mod.detail && typeof mod.detail === "object" && !Array.isArray(mod.detail) ? mod.detail : {};
  if (!mod.article_id) {
    // Since the Relay pipeline (migration 0284) a post has a Relay whether or
    // not it ever has an article, and the Relay is what the player profiles and
    // the /brief hub read. Link the chosen reference there first; the legacy
    // article branches below only matter for a post that predates Relays.
    if (mod.ingestion_id) {
      const linked = await linkRelayReference(
        admin,
        mod.ingestion_id,
        mod.type === "player_match"
          ? { kind: "player", playerId: chosenId }
          : { kind: "team", teamId: chosenId },
      );
      if (linked) {
        await admin
          .from("beacon_brief_moderation")
          .update({
            status: "approved",
            resolved_at: new Date().toISOString(),
            resolved_by: resolvedBy,
            detail: { ...held, resolved_ref_id: chosenId, linked_to: "relay" } as unknown as JsonColumn,
          })
          .eq("id", moderationId)
          .eq("status", "pending");
        return;
      }
    }
    // "Still being written" is only true while the article_write job is queued or
    // running. When that job decided NOT to write (the research stage found no
    // fantasy impact), article_id stays null forever, and telling the admin to try
    // again in a moment sends them back to a row that will never resolve. Read the
    // ingestion's actual state and say which case this is.
    const { data: ing } = mod.ingestion_id
      ? await admin
          .from("news_ingestions")
          .select("status")
          .eq("id", mod.ingestion_id)
          .maybeSingle()
      : { data: null };
    const abandoned =
      ing?.status === "filtered" ||
      ing?.status === "dropped_no_context" ||
      ing?.status === "deleted";
    throw new Error(
      abandoned
        ? "No article was written for this post, so there is nothing to link. Dismiss this item instead."
        : "The Relay for this post is still being written. Try again in a moment.",
    );
  }

  if (mod.type === "player_match") {
    const { data: player } = await admin
      .from("players")
      .select("id")
      .eq("id", chosenId)
      .maybeSingle();
    if (!player) throw new Error("That player no longer exists.");
    const { error } = await admin
      .from("article_players")
      .upsert(
        { article_id: mod.article_id, player_id: chosenId },
        { onConflict: "article_id,player_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
  } else {
    const { data: team } = await admin
      .from("nfl_teams")
      .select("id")
      .eq("id", chosenId)
      .maybeSingle();
    if (!team) throw new Error("That team no longer exists.");
    const { error } = await admin
      .from("article_teams")
      .upsert(
        { article_id: mod.article_id, team_id: chosenId },
        { onConflict: "article_id,team_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
  }
  clearBriefArticleCache();

  await admin
    .from("beacon_brief_moderation")
    .update({
      status: "approved",
      resolved_at: new Date().toISOString(),
      resolved_by: resolvedBy,
      detail: { ...held, resolved_ref_id: chosenId } as unknown as JsonColumn,
    })
    .eq("id", moderationId)
    .eq("status", "pending");
}

/** Dismiss a reference match: no link is written; the row is closed. */
export async function dismissReferenceMatch(
  admin: Admin,
  moderationId: string,
  resolvedBy: string,
): Promise<void> {
  await admin
    .from("beacon_brief_moderation")
    .update({
      status: "rejected",
      resolved_at: new Date().toISOString(),
      resolved_by: resolvedBy,
    })
    .eq("id", moderationId)
    .eq("status", "pending")
    .in("type", ["player_match", "team_match"]);
}
