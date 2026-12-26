import "server-only";

/**
 * Beacon Ranker's persistence (plan section 8): reading and writing runs for a
 * signed-in reader (ranking_builder_runs, migration 0307) and for a guest
 * (ranking_guest_boards, migration 0308), and flushing a run's board into
 * user_ranking_board_players.
 *
 * NOTHING HERE TRUSTS THE BROWSER. The setup is written by the server when a
 * run starts and never accepted from a request afterwards; every answer is
 * folded against it on the server (lib/ranking-boards/builder.ts) before it is
 * appended. A guest's cap, a run's depth and the seed itself all live in that
 * server-written setup, so editing a request changes none of them.
 *
 * Appends are optimistic: `where answer_count = <count read>`. Two tabs cannot
 * both append to the same log; the loser gets "already answered" and resyncs.
 *
 * A BOARD EDITED BY HAND IS NEVER WRITTEN OVER WITHOUT ASKING. Each run keeps
 * `setup.boardMark`, a hash of the player order it last saw or wrote. Only the
 * player list moves it: a rename or a community switch does not. A write whose
 * board no longer matches the mark is refused, and the reader is asked which
 * version to keep.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import {
  isBoardScope,
  MAX_BOARD_PLAYERS,
  normalizeTierBreaks,
  type BoardScope,
} from "@/lib/ranking-boards";
import { describeBoardChange, sameList, type BoardChange } from "./board-change";
import {
  boardForFlush,
  foldRun,
  parseAnswerLog,
  type Answer,
  type RunSetup,
  type RunState,
} from "./builder";

type Client = SupabaseClient<Database>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the page needs to describe a run, stored beside the setup. The fold
 * ignores it. */
export type RunMeta = {
  scope: BoardScope;
  includesDefenders: boolean;
  formatSlug: string;
  formatDisplay: string;
  /** format_configs.scoring_type, for the finishes on the cards. */
  scoringType: string;
  sourceSlug: string | null;
  sourceDisplay: string | null;
  /** One sentence: what the seed is. */
  seedNote: string;
  /** The defender seed's basis sentence, when defenders are in the run. */
  defenderNote: string | null;
  lastCompletedSeason: number;
  boardName: string;
  /** Guests cannot draw tiers (decision 13). */
  tiersAllowed: boolean;
};

export type StoredSetup = RunSetup & {
  meta: RunMeta;
  /** Signed-in runs only: see the header. Missing on runs started before it. */
  boardMark?: string;
};

export function boardMarkOf(playerIds: readonly string[]): string {
  return createHash("sha256").update(playerIds.join(",")).digest("hex");
}

function uuidList(raw: unknown, max: number): string[] | null {
  if (!Array.isArray(raw) || raw.length > max) return null;
  return raw.every((v) => typeof v === "string" && UUID_RE.test(v)) ? (raw as string[]) : null;
}

function intIn(raw: unknown, min: number, max: number): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= min && raw <= max ? raw : null;
}

/** Read a stored setup back. Anything malformed is null, and a null setup is
 * a run that cannot be resumed rather than one folded from garbage. */
export function parseStoredSetup(raw: unknown): StoredSetup | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const seed = uuidList(r.seed, MAX_BOARD_PLAYERS);
  const secondPass = uuidList(r.secondPass, MAX_BOARD_PLAYERS);
  const initialBoard = uuidList(r.initialBoard, MAX_BOARD_PLAYERS);
  const startRank = intIn(r.startRank, 1, MAX_BOARD_PLAYERS + 1);
  const depth = intIn(r.depth, 0, MAX_BOARD_PLAYERS);
  const winsBeforePrompt = intIn(r.winsBeforePrompt, 1, 100);
  const cap = r.cap === null ? null : intIn(r.cap, 1, MAX_BOARD_PLAYERS);
  const breaks = Array.isArray(r.initialBreaks)
    ? normalizeTierBreaks(r.initialBreaks, MAX_BOARD_PLAYERS + 1).breaks
    : [];
  const meta = r.meta as RunMeta | undefined;
  if (
    !seed || !secondPass || !initialBoard || startRank === null || depth === null ||
    winsBeforePrompt === null || (r.cap !== null && cap === null) || !meta ||
    typeof meta !== "object" || !isBoardScope(String(meta.scope))
  ) {
    return null;
  }
  const boardMark =
    typeof r.boardMark === "string" && /^[0-9a-f]{64}$/.test(r.boardMark) ? r.boardMark : undefined;
  return {
    seed, secondPass, initialBoard, startRank, depth, winsBeforePrompt, cap,
    initialBreaks: breaks, meta, ...(boardMark ? { boardMark } : {}),
  };
}

export type AccountRun = {
  kind: "board";
  runId: string;
  boardId: string;
  setup: StoredSetup;
  answers: Answer[];
  count: number;
  checkpointCount: number;
  /** The list the run last saved to the board, or null when the mark does not
   * match it (a half finished write), so no edit counts can be given. */
  savedBoard: string[] | null;
};

export type GuestRun = {
  kind: "guest";
  guestBoardId: string;
  guestId: string;
  setup: StoredSetup;
  answers: Answer[];
  count: number;
  updatedAt: string;
};

export type LoadedRun = AccountRun | GuestRun;

/** A failed read is not a missing run: every loader throws, and only an
 * answered empty result is null. */
function readFailed(what: string, error: { message: string }): Error {
  console.error(`[ranker] ${what} read failed`, error.message);
  return new Error(`[ranker] ${what} read failed: ${error.message}`);
}

/** The signed-in reader's open run on one board. RLS scopes it to the owner. */
export async function loadAccountRun(
  supabase: Client,
  boardId: string,
): Promise<AccountRun | null> {
  if (!UUID_RE.test(boardId)) return null;
  const { data, error } = await supabase
    .from("ranking_builder_runs")
    .select("id, board_id, setup, answers, answer_count, checkpoint_count")
    .eq("board_id", boardId)
    .maybeSingle();
  if (error) throw readFailed("run", error);
  if (!data) return null;
  const setup = parseStoredSetup(data.setup);
  if (!setup) return null;
  const answers = parseAnswerLog(data.answers).slice(0, data.answer_count);
  const saved = boardForFlush(foldRun(setup, answers.slice(0, data.checkpoint_count)).state);
  // A run from before the mark last wrote the board at its checkpoint.
  setup.boardMark ??= boardMarkOf(saved);
  const savedBoard = boardMarkOf(saved) === setup.boardMark ? saved : null;
  // Until the tier pass starts, it starts from the lines on the board now, so
  // lines drawn by hand during a run are not replaced by older ones. The
  // "tiers" answer stores them with the run (writeAccountAnswers).
  if (!answers.some((a) => a.a === "tiers")) {
    const { data: board, error: boardError } = await supabase
      .from("user_ranking_boards")
      .select("tier_breaks")
      .eq("id", data.board_id)
      .maybeSingle();
    if (boardError) throw readFailed("tier lines", boardError);
    if (board) setup.initialBreaks = board.tier_breaks ?? [];
  }
  return {
    kind: "board",
    runId: data.id,
    boardId: data.board_id,
    setup,
    answers,
    count: data.answer_count,
    checkpointCount: data.checkpoint_count,
    savedBoard,
  };
}

/** The signed-in reader's most recently touched open run, for "Resume". */
export async function latestAccountRunBoardId(supabase: Client, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("ranking_builder_runs")
    .select("board_id")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw readFailed("latest run", error);
  return data?.board_id ?? null;
}

/** A guest's board and run. Service-role only: the table has no other policy. */
export async function loadGuestRun(admin: Client, guestId: string): Promise<GuestRun | null> {
  const { data, error } = await admin
    .from("ranking_guest_boards")
    .select("id, guest_id, run_setup, run_answers, answer_count, updated_at")
    .eq("guest_id", guestId)
    .maybeSingle();
  if (error) throw readFailed("guest run", error);
  if (!data) return null;
  const setup = parseStoredSetup(data.run_setup);
  if (!setup) return null;
  return {
    kind: "guest",
    guestBoardId: data.id,
    guestId: data.guest_id,
    setup,
    answers: parseAnswerLog(data.run_answers).slice(0, data.answer_count),
    count: data.answer_count,
    updatedAt: data.updated_at,
  };
}

/** `lost`: somebody else appended first. `failed`: the database did not say. */
export type WriteOutcome = "saved" | "lost" | "failed";

function writeOutcome(data: unknown[] | null, error: { message: string } | null): WriteOutcome {
  if (error) {
    console.error("[ranker] answer write failed", error.message);
    return "failed";
  }
  return (data?.length ?? 0) === 1 ? "saved" : "lost";
}

/**
 * Replace a run's log with `answers` if nobody else changed it since `expected`
 * was read.
 */
export async function writeAccountAnswers(
  supabase: Client,
  run: AccountRun,
  answers: Answer[],
  expected: number,
  checkpointCount?: number,
  setup?: StoredSetup,
): Promise<WriteOutcome> {
  const update: Database["public"]["Tables"]["ranking_builder_runs"]["Update"] = {
    answers: answers as unknown as JsonColumn,
    answer_count: answers.length,
    updated_at: new Date().toISOString(),
  };
  if (checkpointCount !== undefined) update.checkpoint_count = checkpointCount;
  if (setup) update.setup = setup as unknown as JsonColumn;
  const { data, error } = await supabase
    .from("ranking_builder_runs")
    .update(update)
    .eq("id", run.runId)
    .eq("answer_count", expected)
    .select("id");
  return writeOutcome(data, error);
}

export async function writeGuestAnswers(
  admin: Client,
  run: GuestRun,
  answers: Answer[],
  expected: number,
  board: string[],
  leftOff: string[],
): Promise<WriteOutcome> {
  const { data, error } = await admin
    .from("ranking_guest_boards")
    .update({
      run_answers: answers as unknown as JsonColumn,
      answer_count: answers.length,
      player_ids: board,
      left_off_player_ids: leftOff,
      updated_at: new Date().toISOString(),
    })
    .eq("id", run.guestBoardId)
    .eq("answer_count", expected)
    .select("id");
  return writeOutcome(data, error);
}

/** What a flush did: whether it wrote, which tier lines it had to remove, and,
 * when it refused because the board was edited by hand, how it differs.
 * `wrote` marks a failure after the player rows were being changed. */
export type FlushResult = {
  ok: boolean;
  removedTierBreaks: number[];
  changed?: BoardChange;
  wrote?: boolean;
};

/** The board's player rows in board order. */
async function readBoardRows(supabase: Client, boardId: string) {
  return fetchAllRows("ranker board rows", (from, to) =>
    supabase
      .from("user_ranking_board_players")
      .select("id, player_id")
      .eq("board_id", boardId)
      .order("rank_position", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
}

/** The mark of the board as it stands. */
export async function readBoardMark(supabase: Client, boardId: string): Promise<string> {
  return boardMarkOf((await readBoardRows(supabase, boardId)).map((r) => r.player_id));
}

/** How the board was edited, or null when it was not edited by hand since the
 * mark (or already reads the same as what writing `board` would leave). */
function handEdit(
  current: string[],
  board: string[],
  mark: string | undefined,
  savedBoard: string[] | null,
): BoardChange | null {
  const currentMark = boardMarkOf(current);
  if (currentMark === mark || sameList(current, board)) return null;
  return {
    boardMark: currentMark,
    counts: savedBoard ? describeBoardChange(savedBoard, board, current) : null,
  };
}

/** The question to ask before the page shows an open run, if any. */
export async function loadBoardChange(supabase: Client, run: AccountRun): Promise<BoardChange | null> {
  const current = (await readBoardRows(supabase, run.boardId)).map((r) => r.player_id);
  return handEdit(
    current,
    boardForFlush(foldRun(run.setup, run.answers).state),
    run.setup.boardMark,
    run.savedBoard,
  );
}

/**
 * Write a run's board into user_ranking_board_players: remove the players no
 * longer on it, upsert everyone else at their rank, record who was LEFT OFF
 * (a judgment the community merge reads), and keep every tier line at its
 * rank unless the tier pass produced new ones.
 *
 * Runs on the reader's own session client, so the owner-only RLS policies are
 * the backstop for every write.
 *
 * `expectedMark` is the run's board mark. A board that no longer matches it was
 * edited by hand: nothing is written and `changed` says how it differs. Null
 * writes regardless, for a reader who chose the Ranker's list.
 *
 * Returns the tier lines the write REMOVED because the board now ends at or
 * before them, so the caller can tell the reader (CLAUDE.md: a line at or past
 * the last rank is removed and the reader is told). Empty when none were.
 */
export async function flushAccountBoard(
  supabase: Client,
  boardId: string,
  board: string[],
  state: RunState,
  opts: {
    tierBreaks: number[] | null;
    expectedMark: string | null;
    savedBoard: string[] | null;
  },
): Promise<FlushResult> {
  const failed: FlushResult = { ok: false, removedTierBreaks: [] };
  // Read the board, check it, then claim it by its updated_at before the first
  // row changes, so a save that lands in between is read again.
  let claimed: {
    rows: Awaited<ReturnType<typeof readBoardRows>>;
    tierBreaks: number[] | null;
    leftOff: string[] | null;
    at: string;
  } | null = null;
  for (let attempt = 0; attempt < 3 && !claimed; attempt += 1) {
    const { data: boardRow, error } = await supabase
      .from("user_ranking_boards")
      .select("updated_at, tier_breaks, left_off_player_ids")
      .eq("id", boardId)
      .maybeSingle();
    // A failed read is not an empty board: its tier lines and left off list
    // would be written back as nothing.
    if (error || !boardRow) return failed;
    const rows = await readBoardRows(supabase, boardId);
    if (opts.expectedMark !== null) {
      const current = rows.map((r) => r.player_id);
      const changed = handEdit(current, board, opts.expectedMark, opts.savedBoard);
      if (changed) return { ...failed, changed };
    }
    const at = new Date().toISOString();
    const claim = await supabase
      .from("user_ranking_boards")
      .update({ updated_at: at })
      .eq("id", boardId)
      .eq("updated_at", boardRow.updated_at)
      .select("id");
    if (claim.error) return failed;
    if ((claim.data?.length ?? 0) === 1) {
      claimed = { rows, tierBreaks: boardRow.tier_breaks, leftOff: boardRow.left_off_player_ids, at };
    }
  }
  if (!claimed) return failed;
  const existing = claimed.rows;
  const partial: FlushResult = { ...failed, wrote: true };
  const keep = new Set(board);
  const removals = existing.filter((r) => !keep.has(r.player_id)).map((r) => r.player_id);
  for (let i = 0; i < removals.length; i += 200) {
    const { error } = await supabase
      .from("user_ranking_board_players")
      .delete()
      .eq("board_id", boardId)
      .in("player_id", removals.slice(i, i + 200));
    if (error) return partial;
  }
  const nowIso = claimed.at;
  for (let i = 0; i < board.length; i += 500) {
    const rows = board.slice(i, i + 500).map((playerId, j) => ({
      board_id: boardId,
      player_id: playerId,
      rank_position: i + j + 1,
      updated_at: nowIso,
    }));
    const { error } = await supabase
      .from("user_ranking_board_players")
      .upsert(rows, { onConflict: "board_id,player_id" });
    if (error) return partial;
  }

  const leftOff = [
    ...new Set([...(claimed.leftOff ?? []), ...state.leftOff]),
  ].filter((id) => !keep.has(id)).slice(0, MAX_BOARD_PLAYERS);
  const { breaks, removed } = normalizeTierBreaks(
    opts.tierBreaks ?? claimed.tierBreaks ?? [],
    board.length,
  );
  const { error } = await supabase
    .from("user_ranking_boards")
    .update({
      tier_breaks: breaks,
      left_off_player_ids: leftOff,
      ...(opts.tierBreaks && opts.tierBreaks.length > 0 ? { tiers_enabled: true } : {}),
      updated_at: nowIso,
    })
    .eq("id", boardId);
  return error ? partial : { ok: true, removedTierBreaks: removed };
}
