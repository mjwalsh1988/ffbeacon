import "server-only";

/**
 * How many ranking boards the signed-in account can have: the "ranking-boards"
 * premium feature, answered as a number.
 *
 * The switch and the start date come from the membership settings and who is a
 * member comes from getMembershipAccess, as for the Game Plan. Two things differ:
 * the defaults for a row never read are not used, and a failed read is its own
 * answer (null). A caller then changes nothing and says so, because "free" could
 * lock a member out and "member" could give the limit away.
 */

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/server";
import { getMembershipAccess } from "./access";
import { loadAdReader, loadAdWindow } from "./ad-state";
import {
  boardsToDelete,
  canAddBoard,
  createRefusal,
  LIMIT_UNREAD,
  lockedSentence,
  type BoardLimit,
  type BoardUsage,
} from "./board-usage";
import { boardLimitsDiffer } from "./copy";
import { isFeaturePremium } from "./features";
import { lastGoodMembershipSettings, loadMembershipSettingsStrict } from "./settings";

type Client = SupabaseClient<Database>;

/** A refusal as an action returns it. `plusOffer`: Beacon Plus can be offered beside it. */
export type BoardRefusal = { ok: false; error: string; plusOffer?: true };

/** The stored row, or the last one this server read. Throws when there is neither. */
async function boardSettings() {
  try {
    return await loadMembershipSettingsStrict(createAdminClient());
  } catch (err) {
    const last = lastGoodMembershipSettings();
    if (!last) throw err;
    console.error("[membership] board limit using the last settings", err instanceof Error ? err.message : err);
    return last;
  }
}

/** Null when it could not be read. */
export const loadBoardLimit = cache(async (): Promise<BoardLimit | null> => {
  try {
    const settings = await boardSettings();
    const limits = settings.rankingBoards;
    if (!isFeaturePremium(settings, "ranking-boards", new Date())) {
      return { ...limits, plan: "everyone", limit: limits.memberLimit };
    }
    const access = await getMembershipAccess();
    if (access.isAdmin || access.isMember) return { ...limits, plan: "member", limit: limits.memberLimit };
    if (access.checkFailed || !access.userId) return null;
    return { ...limits, plan: "free", limit: limits.freeLimit };
  } catch (err) {
    console.error("[membership] board limit read failed", err instanceof Error ? err.message : err);
    return null;
  }
});

async function countBoards(supabase: Client, userId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("user_ranking_boards")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error || count === null) {
    console.error("[membership] board count failed", error?.code, error?.message);
    return null;
  }
  return count;
}

/** Null when the limit or the count could not be read. */
export async function loadBoardUsage(supabase: Client, userId: string): Promise<BoardUsage | null> {
  const [limit, count] = await Promise.all([loadBoardLimit(), countBoards(supabase, userId)]);
  return limit && count !== null ? { ...limit, count } : null;
}

/**
 * What may be offered beside a limit. "membership" is a reader with an order, a
 * renewal or a later start already on their membership page, who is not asked to
 * buy again. Null offers nothing.
 */
export async function loadBoardOffer(limit: BoardLimit): Promise<"buy" | "membership" | null> {
  if (limit.plan !== "free" || !boardLimitsDiffer(limit)) return null;
  const reader = await loadAdReader();
  if (reader === "member" || reader === "pending") return "membership";
  return reader === "sell" && (await loadAdWindow(new Date(), "ranking-boards")) ? "buy" : null;
}

const UNREAD: BoardRefusal = { ok: false, error: LIMIT_UNREAD };

export async function boardRefusal(limit: BoardLimit, error: string): Promise<BoardRefusal> {
  return { ok: false, error, ...((await loadBoardOffer(limit)) === "buy" ? { plusOffer: true as const } : {}) };
}

/** Before any change to a board that exists. Null means go ahead. Deleting never asks. */
export async function boardEditRefusal(supabase: Client, userId: string): Promise<BoardRefusal | null> {
  const limit = await loadBoardLimit();
  if (!limit) return UNREAD;
  if (limit.plan === "everyone") return null;
  const count = await countBoards(supabase, userId);
  if (count === null) return UNREAD;
  const usage = { ...limit, count };
  return boardsToDelete(usage) > 0 ? boardRefusal(limit, lockedSentence(usage)) : null;
}

/** Before a board is made. Its `usage` carries the limit createRankingBoard needs. */
export async function checkBoardRoom(
  supabase: Client,
  userId: string,
): Promise<{ ok: true; usage: BoardUsage } | { ok: false; usage: BoardUsage | null; refusal: BoardRefusal }> {
  const usage = await loadBoardUsage(supabase, userId);
  if (!usage) return { ok: false, usage: null, refusal: UNREAD };
  if (canAddBoard(usage)) return { ok: true, usage };
  return { ok: false, usage, refusal: await boardRefusal(usage, createRefusal(usage)) };
}

export interface NewBoard {
  name: string;
  scope: string;
  includesDefenders: boolean;
  formatConfigId?: string | null;
  seedSourceSlug?: string | null;
  leftOffPlayerIds?: string[];
  /** One press of "Start ranking". A repeat gets the board it already made. */
  requestKey?: string | null;
}

/**
 * The account's board from an earlier call with this request key, or null when
 * there is none. Undefined when it could not be read, which is not "none".
 */
export async function findRequestedBoard(
  supabase: Client,
  userId: string,
  requestKey: string | null,
): Promise<string | null | undefined> {
  if (!requestKey) return null;
  const { data, error } = await supabase
    .from("user_ranking_boards")
    .select("id")
    .eq("user_id", userId)
    // Typed as another column until database.types.ts is regenerated after 0419.
    .eq("request_key" as "id", requestKey)
    .maybeSingle();
  if (error) {
    console.error("[rankings] board lookup failed", error.code, error.message);
    return undefined;
  }
  return data?.id ?? null;
}

/** Typed here until database.types.ts is regenerated after migration 0419. */
type CreateBoardClient = {
  rpc(
    fn: "create_ranking_board",
    args: {
      p_user_id: string;
      p_limit: number;
      p_name: string;
      p_scope: string;
      p_includes_defenders: boolean;
      p_format_config_id: string | null;
      p_seed_source_slug: string | null;
      p_left_off_player_ids: string[];
      p_request_key: string | null;
    },
  ): PromiseLike<{ data: string | null; error: { code?: string; message: string } | null }>;
};

/**
 * The only way the site makes a board. The database counts again under a lock per
 * account (migration 0419), so two creates at once cannot pass the limit.
 * `userId` must come from the session and `usage` from checkBoardRoom. `full` is
 * the usage to describe when another create took the last place.
 */
export async function createRankingBoard(
  userId: string,
  usage: BoardUsage,
  board: NewBoard,
): Promise<{ ok: true; boardId: string } | { ok: false; full: BoardUsage | null }> {
  const { data, error } = await (createAdminClient() as unknown as CreateBoardClient).rpc("create_ranking_board", {
    p_user_id: userId,
    p_limit: usage.limit,
    p_name: board.name,
    p_scope: board.scope,
    p_includes_defenders: board.includesDefenders,
    p_format_config_id: board.formatConfigId ?? null,
    p_seed_source_slug: board.seedSourceSlug ?? null,
    p_left_off_player_ids: board.leftOffPlayerIds ?? [],
    p_request_key: board.requestKey ?? null,
  });
  if (!error && data) return { ok: true, boardId: data };
  console.error("[rankings] create board failed", error?.code, error?.message);
  const full = error?.message.includes("board_limit")
    ? { ...usage, count: Math.max(usage.count, usage.limit) }
    : null;
  return { ok: false, full };
}
