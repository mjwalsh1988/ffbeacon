/**
 * One server copy of the ranked board per format, player pool and season.
 *
 * The board is the same for every reader and moves only with the nightly jobs,
 * so it is kept for a few minutes. The key carries a five minute time bucket:
 * unstable_cache hands back an expired entry while it rebuilds, so without it
 * the first reader after a quiet spell would get a copy hours old.
 *
 * Only a complete board is kept: an error, an
 * empty answer, a failed supporting read or a missing ADP market is returned to
 * the caller that built it and built again on the next request.
 *
 * Bump BOARD_CACHE_VERSION whenever the shape of BoardResult or RankedPlayer
 * changes: the Vercel data cache survives a deploy.
 */

import "server-only";
import { unstable_cache } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { loadRankedBoard } from "./board-loader";
import { adpFormatKeyCandidates, attachAdpToPlayers } from "./adp";
import { resolveAdpSnapshot } from "./history-lookup";
import type { BoardResult } from "./board-types";
import type { PlayerPool } from "./types";

type Client = SupabaseClient<Database>;

export const BOARD_CACHE_VERSION = "otc-board-v1";

/** Carries an unkeepable board out of the cached function, which keeps nothing
 *  when it throws. */
class UnkeptBoard extends Error {
  constructor(readonly board: BoardResult) {
    super("on-the-clock board not cached");
  }
}

async function buildBoard(
  admin: Client,
  formatSlug: string,
  pool: PlayerPool,
  rookieSeason: string,
): Promise<BoardResult> {
  const board = await loadRankedBoard(admin, { formatSlug, rookieSeason });
  if (board.status !== "ok") return board;

  // The latest Sleeper ADP for this format's market. Best-effort: an ADP outage
  // degrades to a board with adp null everywhere, never a failed board.
  try {
    const adp = await resolveAdpSnapshot(admin, {
      keyCandidates: adpFormatKeyCandidates(board.formatSlug, pool),
      targetDate: null,
      completedAtMs: null,
      draftStartAtMs: null,
    });
    board.players = attachAdpToPlayers(board.players, adp.adpBySleeperId);
    board.adpFormatKey = adp.adpKey;
    board.adpSnapshotDate = adp.snapshotDate;
  } catch (err) {
    console.error("[on-the-clock/board] ADP attach failed", err);
    board.adpFormatKey = null;
    board.adpSnapshotDate = null;
  }
  return board;
}

function keepable(board: BoardResult): boolean {
  return (
    board.status === "ok" &&
    board.players.length > 0 &&
    !board.degraded &&
    Boolean(board.adpFormatKey)
  );
}

export async function loadSharedBoard(
  admin: Client,
  formatSlug: string,
  pool: PlayerPool,
  rookieSeason: string,
): Promise<BoardResult> {
  const bucket = String(Math.floor(Date.now() / (CACHE_TTL.fiveMinutes * 1000)));
  const load = unstable_cache(
    async () => {
      const board = await buildBoard(admin, formatSlug, pool, rookieSeason);
      if (!keepable(board)) throw new UnkeptBoard(board);
      return board;
    },
    [BOARD_CACHE_VERSION, formatSlug, pool, rookieSeason, bucket],
    { revalidate: CACHE_TTL.fiveMinutes, tags: [CACHE_TAGS.playerValues] },
  );
  try {
    return await load();
  } catch (err) {
    if (err instanceof UnkeptBoard) return err.board;
    throw err;
  }
}
