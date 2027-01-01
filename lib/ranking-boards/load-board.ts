/**
 * The shared read of a member's Beacon Ranker board for surfaces outside the
 * board editor, starting with the mock draft import picker (plan 10.3).
 *
 *   loadBoardWithPlayers   one board and its players in board order.
 *   listBoardsForUser      a user's boards with player counts, for the picker.
 *   describeBoardMismatch  why a board does not fit a room, in plain words.
 *
 * loadBoardWithPlayers checks access itself, so the caller states what it
 * expects:
 *   owner      the board belongs to access.userId.
 *   published  the board is in mock_draft_public_boards, its publisher still
 *              owns it, still holds mock_draft.publish_board and is not
 *              suspended (offerablePublishers in lib/mock-draft/public-boards).
 *              That table is service role only, so this needs the admin client.
 *              The board's name is the public label, never the owner's private
 *              name.
 * Every refusal is the same not_found answer as a board that does not exist.
 *
 * listBoardsForUser checks nothing: its userId must come from the session,
 * never from the request.
 *
 * No result carries an auth user id or a board row id. A failed read throws and
 * is never a partial or empty board.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { offerablePublishers } from "@/lib/mock-draft/public-boards";
import {
  isBoardScope,
  isSinglePositionScope,
  readSleeperId,
  type BoardPlayer,
  type BoardScope,
} from "@/lib/ranking-boards";
import { positionNoun } from "@/lib/site";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type Client = SupabaseClient<Database>;

export interface BoardFormat {
  slug: string;
  displayName: string;
}

export interface BoardSummary {
  id: string;
  name: string;
  scope: BoardScope;
  includesDefenders: boolean;
  /** Null when the board was not built for a format. */
  format: BoardFormat | null;
  updatedAt: string;
}

export interface LoadedBoard extends BoardSummary {
  tiersEnabled: boolean;
  tierBreaks: number[];
  tierLabels: Record<string, string>;
}

export interface LoadedBoardPlayer extends Omit<BoardPlayer, "rowId"> {
  rankPosition: number;
}

/** Who the caller says may see the board. userId comes from the session. */
export type BoardAccess =
  { kind: "owner"; userId: string } | { kind: "published" };

export type BoardWithPlayers =
  | { status: "ok"; board: LoadedBoard; players: LoadedBoardPlayer[] }
  | { status: "not_found" };

export interface BoardListEntry extends BoardSummary {
  playerCount: number;
}

const SUMMARY_COLUMNS =
  "id, name, scope, includes_defenders, updated_at, format_configs(slug, display_name)";

type SummaryRow = {
  id: string;
  name: string;
  scope: string;
  includes_defenders: boolean;
  updated_at: string;
  format_configs: { slug: string; display_name: string } | null;
};

function toSummary(row: SummaryRow): BoardSummary {
  return {
    id: row.id,
    name: row.name,
    scope: isBoardScope(row.scope) ? row.scope : "overall",
    includesDefenders: row.includes_defenders,
    format: row.format_configs
      ? {
          slug: row.format_configs.slug,
          displayName: row.format_configs.display_name,
        }
      : null,
    updatedAt: row.updated_at,
  };
}

type PlayerJoin = {
  slug: string;
  first_name: string;
  last_name: string;
  full_name: string | null;
  position: string;
  team: string | null;
  external_ids: Record<string, unknown> | null;
};

/** Whose board may be read, and the public label if published. Null refuses. */
async function resolveAccess(
  boardId: string,
  access: BoardAccess,
  client: Client,
): Promise<{ ownerId: string; label: string | null } | null> {
  if (access.kind === "owner") {
    return access.userId ? { ownerId: access.userId, label: null } : null;
  }
  const { data, error } = await client
    .from("mock_draft_public_boards")
    .select("publisher_id, label")
    .eq("board_id", boardId)
    .maybeSingle();
  if (error) throw new Error(`published board read failed: ${error.message}`);
  if (!data) return null;
  const offerable = await offerablePublishers([data.publisher_id]);
  if (!offerable.has(data.publisher_id)) return null;
  return { ownerId: data.publisher_id, label: data.label };
}

export async function loadBoardWithPlayers(
  boardId: string,
  access: BoardAccess,
  client: Client,
): Promise<BoardWithPlayers> {
  const allowed = await resolveAccess(boardId, access, client);
  if (!allowed) return { status: "not_found" };

  const { data, error } = await client
    .from("user_ranking_boards")
    .select(`${SUMMARY_COLUMNS}, tiers_enabled, tier_breaks, tier_labels`)
    .eq("id", boardId)
    .eq("user_id", allowed.ownerId)
    .maybeSingle();
  if (error) throw new Error(`ranking board read failed: ${error.message}`);
  if (!data) return { status: "not_found" };

  const rows = await fetchAllRows("ranking board players", (from, to) =>
    client
      .from("user_ranking_board_players")
      .select(
        "id, player_id, rank_position, players!inner(slug, first_name, last_name, full_name, position, team, external_ids)",
      )
      .eq("board_id", boardId)
      .order("rank_position", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );

  // Pages are read by offset, so a reorder between two of them repeats one
  // player and drops another.
  if (new Set(rows.map((row) => row.player_id)).size !== rows.length) {
    throw new Error("ranking board changed while it was being read, try again");
  }

  return {
    status: "ok",
    board: {
      ...toSummary(data),
      name: allowed.label ?? data.name,
      tiersEnabled: data.tiers_enabled,
      tierBreaks: data.tier_breaks ?? [],
      tierLabels: (data.tier_labels ?? {}) as Record<string, string>,
    },
    players: rows.map((row) => {
      const p = row.players as unknown as PlayerJoin;
      return {
        playerId: row.player_id,
        rankPosition: row.rank_position,
        slug: p.slug,
        name: p.full_name ?? `${p.first_name} ${p.last_name}`,
        position: p.position,
        team: p.team,
        sleeperId: readSleeperId(p.external_ids),
      };
    }),
  };
}

/**
 * The user's boards, most recently changed first. Players are counted, not read.
 * userId must come from the session, never from the request.
 */
export async function listBoardsForUser(
  userId: string,
  client: Client,
): Promise<BoardListEntry[]> {
  const boards = await fetchAllRows("ranking boards", (from, to) =>
    client
      .from("user_ranking_boards")
      .select(`${SUMMARY_COLUMNS}, user_ranking_board_players(count)`)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );

  return boards.map((row) => {
    const count = (
      row.user_ranking_board_players as unknown as { count: number }[] | null
    )?.[0]?.count;
    if (count === undefined)
      throw new Error("ranking board count failed: no count returned");
    return { ...toSummary(row), playerCount: count };
  });
}

/**
 * The note the picker shows beside a board that does not fit the room, or null
 * when it does. A board with no format is not called a format mismatch.
 */
export function describeBoardMismatch(
  board: Pick<BoardSummary, "scope" | "format">,
  roomFormat: BoardFormat,
): string | null {
  const notes: string[] = [];
  if (board.format && board.format.slug !== roomFormat.slug) {
    notes.push(`Built for ${board.format.displayName}`);
  }
  if (board.scope === "defense") {
    notes.push("Ranks only defensive players");
  } else if (isSinglePositionScope(board.scope)) {
    notes.push(`Ranks only ${positionNoun(board.scope, "plural")}`);
  }
  return notes.length ? notes.join(". ") : null;
}
