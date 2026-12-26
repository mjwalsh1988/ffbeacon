"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import type { JsonColumn } from "@/lib/json-column";
import {
  BOARD_SCOPES,
  MAX_BOARD_NAME_LENGTH,
  MAX_BOARD_PLAYERS,
  breaksFromTiers,
  isBoardScope,
  normalizeTierBreaks,
  type BoardScope,
} from "@/lib/ranking-boards";
import { resolveBoardProvenance } from "@/lib/ranking-boards/provenance";

export type ActionResult = { ok: true } | { ok: false; error: string };

const BOARDS_TABLE = "user_ranking_boards";
const BOARD_PLAYERS_TABLE = "user_ranking_board_players";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Server actions for the My Rankings surfaces: creating, saving and deleting
 * boards. Every write re-derives the caller from the request-scoped session
 * client and relies on the owner-only RLS policies on user_ranking_boards
 * (auth.uid() = user_id) as the backstop, never on an id or ownership claim the
 * client sends.
 */

/** Confirms a board exists, belongs to the caller, and returns its current
 * tier settings. */
async function verifyBoardOwner(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  boardId: string,
): Promise<
  | { ok: true; tiersEnabled: boolean; tierBreaks: number[] }
  | { ok: false; error: string }
> {
  if (!isUuid(boardId)) return { ok: false, error: "Could not find that board." };
  const { data: board } = await supabase
    .from(BOARDS_TABLE)
    .select("user_id, tiers_enabled, tier_breaks")
    .eq("id", boardId)
    .maybeSingle();
  if (!board || board.user_id !== userId) {
    return { ok: false, error: "Could not find that board." };
  }
  return { ok: true, tiersEnabled: board.tiers_enabled, tierBreaks: board.tier_breaks ?? [] };
}

/**
 * Create a new ranking board, owned by the caller. Name and scope are
 * validated server-side (never trust the client); the owner-only RLS insert
 * policy is the backstop for user_id.
 */
export async function createBoard(
  rawName: string,
  rawScope: string,
  rawIncludesDefenders = false,
): Promise<{ ok: true; boardId: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (name.length === 0 || name.length > MAX_BOARD_NAME_LENGTH) {
    return { ok: false, error: "Give your board a name." };
  }
  const scope: BoardScope = isBoardScope(rawScope) ? rawScope : "overall";
  if (!BOARD_SCOPES.includes(scope)) {
    return { ok: false, error: "That is not a valid board scope." };
  }

  // Defenders widen an overall board only; the database refuses the flag on
  // any other scope, so it is dropped here rather than failing the insert.
  const includesDefenders = scope === "overall" && rawIncludesDefenders === true;

  const { data, error } = await supabase
    .from(BOARDS_TABLE)
    .insert({ user_id: user.id, name, scope, includes_defenders: includesDefenders })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[rankings] create board failed", error?.code, error?.message);
    return { ok: false, error: "Could not create the board. Please try again." };
  }

  revalidatePath("/my-beacon/rankings");
  return { ok: true, boardId: data.id };
}

/**
 * Delete a board (and, via ON DELETE CASCADE, all of its player rows).
 * RLS restricts the delete to the owner; we also re-verify ownership first so
 * a caller gets a clear "not found" instead of a silent zero-row delete.
 */
export async function deleteBoard(boardId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const owned = await verifyBoardOwner(supabase, user.id, boardId);
  if (!owned.ok) return owned;

  const { error } = await supabase.from(BOARDS_TABLE).delete().eq("id", boardId);
  if (error) return { ok: false, error: "Could not delete the board. Please try again." };

  revalidatePath("/my-beacon/rankings");
  return { ok: true };
}

/**
 * Persist the board editor's player list and its tier breaks together, because
 * a break means "a line after rank N" and is only meaningful against the list
 * it was drawn on.
 *
 * Deletes rows removed since the last save, then upserts the rest in board
 * order (rank_position = index + 1, matching what the reader sees). The breaks
 * are normalized against the saved length, so a line that fell off the end of
 * a shortened board is dropped rather than stored. Ownership is re-verified
 * from scratch and every id is validated before it reaches the database; the
 * owner-only RLS policies are the backstop.
 *
 * The board's updated_at moves on every save. The community build counts the
 * MOST RECENTLY CHANGED board per (account, format, scope), so a reorder has
 * to count as a change.
 */
export async function saveBoardPlayers(
  boardId: string,
  removals: string[],
  playerIds: string[],
  tierBreaks: number[],
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const owned = await verifyBoardOwner(supabase, user.id, boardId);
  if (!owned.ok) return owned;

  if (!Array.isArray(removals) || !Array.isArray(playerIds) || !Array.isArray(tierBreaks)) {
    return { ok: false, error: "Could not read your board changes." };
  }
  if (playerIds.length > MAX_BOARD_PLAYERS || removals.length > MAX_BOARD_PLAYERS) {
    return { ok: false, error: "That board has too many players to save." };
  }
  if (!removals.every(isUuid) || !playerIds.every(isUuid)) {
    return { ok: false, error: "Could not read your board changes." };
  }
  if (new Set(playerIds).size !== playerIds.length) {
    return { ok: false, error: "Could not read your board changes." };
  }
  if (tierBreaks.length > 100) {
    return { ok: false, error: "Could not read your tier breaks." };
  }
  const breaks = normalizeTierBreaks(tierBreaks, playerIds.length).breaks;

  if (removals.length > 0) {
    const { error } = await supabase
      .from(BOARD_PLAYERS_TABLE)
      .delete()
      .eq("board_id", boardId)
      .in("player_id", removals);
    if (error) return { ok: false, error: "Could not save your changes. Please try again." };
  }

  const nowIso = new Date().toISOString();
  if (playerIds.length > 0) {
    const rows = playerIds.map((playerId, index) => ({
      board_id: boardId,
      player_id: playerId,
      rank_position: index + 1,
      updated_at: nowIso,
    }));
    const { error } = await supabase
      .from(BOARD_PLAYERS_TABLE)
      .upsert(rows, { onConflict: "board_id,player_id" });
    if (error) return { ok: false, error: "Could not save your changes. Please try again." };
  }

  const { error: boardError } = await supabase
    .from(BOARDS_TABLE)
    .update({ tier_breaks: breaks, updated_at: nowIso })
    .eq("id", boardId);
  if (boardError) return { ok: false, error: "Could not save your changes. Please try again." };

  return { ok: true };
}

/**
 * Persist board metadata: name, whether tiers show, custom tier labels, the
 * community opt-out, and (for a board made before boards remembered one) the
 * format it is for. Every field is optional (the editor debounces and
 * coalesces several controls into one patch) and every field present is
 * validated against the same bounds the database enforces, so a bad value
 * fails here with a clear message instead of a raw constraint error.
 */
export async function saveBoardMeta(
  boardId: string,
  patch: {
    name?: string;
    tiersEnabled?: boolean;
    tierLabels?: Record<string, string>;
    communityOptOut?: boolean;
    formatSlug?: string;
  },
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const owned = await verifyBoardOwner(supabase, user.id, boardId);
  if (!owned.ok) return owned;

  const update: {
    name?: string;
    tiers_enabled?: boolean;
    tier_labels?: JsonColumn;
    community_opt_out?: boolean;
    format_config_id?: string;
    updated_at?: string;
  } = {};

  if (patch.name !== undefined) {
    const name = typeof patch.name === "string" ? patch.name.trim() : "";
    if (name.length === 0 || name.length > MAX_BOARD_NAME_LENGTH) {
      return { ok: false, error: "Give your board a name." };
    }
    update.name = name;
  }
  if (patch.tiersEnabled !== undefined) {
    update.tiers_enabled = Boolean(patch.tiersEnabled);
  }
  if (patch.communityOptOut !== undefined) {
    update.community_opt_out = Boolean(patch.communityOptOut);
  }
  if (patch.formatSlug !== undefined) {
    const provenance = await resolveBoardProvenance(supabase, patch.formatSlug, null);
    if (!provenance) return { ok: false, error: "That is not a format we rank." };
    update.format_config_id = provenance.format.id;
  }
  if (patch.tierLabels !== undefined) {
    if (
      typeof patch.tierLabels !== "object" ||
      patch.tierLabels === null ||
      Array.isArray(patch.tierLabels)
    ) {
      return { ok: false, error: "Could not read your tier labels." };
    }
    const cleanedLabels: Record<string, string> = {};
    for (const [key, value] of Object.entries(patch.tierLabels)) {
      if (!/^[0-9]{1,2}$/.test(key) || typeof value !== "string") {
        return { ok: false, error: "Could not read your tier labels." };
      }
      const label = value.trim().slice(0, 40);
      if (label.length > 0) cleanedLabels[key] = label;
    }
    update.tier_labels = cleanedLabels as unknown as JsonColumn;
  }

  if (Object.keys(update).length === 0) return { ok: true };
  update.updated_at = new Date().toISOString();

  const { error } = await supabase.from(BOARDS_TABLE).update(update).eq("id", boardId);
  if (error) return { ok: false, error: "Could not save your changes. Please try again." };

  return { ok: true };
}

export type ImportedBoardPlayer = {
  playerId: string;
  tier: number | null;
};

/**
 * Replace the whole board with an imported rankings list: deletes every
 * existing row, then inserts the imported set. The source's published tiers
 * become tier BREAKS (a line wherever the source's tier changes between two
 * neighbors), and the tier labels reset, because a label named for the old
 * tier 2 would now sit on whatever the source put there.
 *
 * The board also records where it came from (plan decision 5): the format the
 * import was for and the source that actually answered, each checked against
 * the registry. A board imported without the builder therefore carries a
 * format and can count toward the community rankings.
 *
 * Returns the final order and breaks, so the client can rebuild its display
 * list (name/position/etc, which this table never stores) without a second
 * round trip.
 */
export async function replaceBoardFromImport(
  boardId: string,
  imported: ImportedBoardPlayer[],
  provenance: { formatSlug: string; sourceSlug: string | null },
): Promise<
  | {
      ok: true;
      order: string[];
      tierBreaks: number[];
      /** True when the source carried tiers that became breaks. */
      importedTiers: boolean;
    }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const owned = await verifyBoardOwner(supabase, user.id, boardId);
  if (!owned.ok) return owned;

  if (!Array.isArray(imported)) {
    return { ok: false, error: "Could not read the imported rankings." };
  }
  if (imported.length > MAX_BOARD_PLAYERS) {
    return { ok: false, error: "That import has too many players." };
  }
  const seen = new Set<string>();
  for (const p of imported) {
    if (!isUuid(p?.playerId) || seen.has(p.playerId)) {
      return { ok: false, error: "Could not read the imported rankings." };
    }
    if (p.tier !== null && (!Number.isInteger(p.tier) || p.tier < 1)) {
      return { ok: false, error: "Could not read the imported rankings." };
    }
    seen.add(p.playerId);
  }

  const resolved = await resolveBoardProvenance(
    supabase,
    provenance?.formatSlug,
    provenance?.sourceSlug ?? null,
  );
  if (!resolved) {
    return { ok: false, error: "Could not read the imported rankings." };
  }

  const order = imported.map((p) => p.playerId);
  const hasTiers = imported.some((p) => p.tier !== null);
  const tierBreaks = hasTiers ? breaksFromTiers(imported.map((p) => p.tier)) : [];

  const { error: deleteError } = await supabase
    .from(BOARD_PLAYERS_TABLE)
    .delete()
    .eq("board_id", boardId);
  if (deleteError) {
    return { ok: false, error: "Could not replace the board. Please try again." };
  }

  const nowIso = new Date().toISOString();
  const { error: metaError } = await supabase
    .from(BOARDS_TABLE)
    .update({
      tier_breaks: tierBreaks,
      tier_labels: {},
      format_config_id: resolved.format.id,
      seed_source_slug: resolved.sourceSlug,
      left_off_player_ids: [],
      updated_at: nowIso,
    })
    .eq("id", boardId);
  if (metaError) {
    return { ok: false, error: "Could not replace the board. Please try again." };
  }

  if (order.length > 0) {
    const rows = order.map((playerId, index) => ({
      board_id: boardId,
      player_id: playerId,
      rank_position: index + 1,
      updated_at: nowIso,
    }));
    const { error: insertError } = await supabase.from(BOARD_PLAYERS_TABLE).insert(rows);
    if (insertError) {
      return { ok: false, error: "Could not replace the board. Please try again." };
    }
  }

  return { ok: true, order, tierBreaks, importedTiers: tierBreaks.length > 0 };
}
