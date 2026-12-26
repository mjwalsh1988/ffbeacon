"use server";

/**
 * Beacon Ranker server actions (plan sections 5 and 8).
 *
 * Every action re-derives who is asking: the session for a signed-in reader,
 * the httpOnly guest cookie for everyone else. A request can name a board, but
 * ownership is re-checked (and RLS backs it up); it can never name a guest,
 * because a guest is only ever the caller's own cookie.
 *
 * VALIDATE, THEN METER, THEN WORK. A malformed request is refused before it
 * costs the caller a rate-limit slot, and a slot is claimed before anything
 * expensive (the seed read, a write).
 *
 * A run that makes a board is held to the account's board limit, and an account
 * over it can only end a run (lib/membership/board-limit.ts). A guest's one
 * board is not an account's, so it counts when it is claimed.
 */

import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { getActiveFormats } from "@/lib/source";
import type { BoardChange } from "@/lib/ranking-boards/board-change";
import { positionHeading } from "@/lib/site";
import {
  isBoardScope,
  isDefenderScope,
  isSinglePositionScope,
  MAX_BOARD_NAME_LENGTH,
  MAX_BOARD_PLAYERS,
  scopePositions,
  type BoardScope,
} from "@/lib/ranking-boards";
import {
  boardForFlush,
  foldRun,
  parseAnswer,
  parseAnswerLog,
  validateAnswer,
  type Answer,
} from "@/lib/ranking-boards/builder";
import { loadRankingBuilderSettings } from "@/lib/ranking-boards/settings";
import { loadDefenderSeed, loadOffenseSeed } from "@/lib/ranking-boards/seed";
import { resolveBoardProvenance } from "@/lib/ranking-boards/provenance";
import {
  boardMarkOf,
  flushAccountBoard,
  loadAccountRun,
  loadBoardChange,
  loadGuestRun,
  parseStoredSetup,
  readBoardMark,
  writeAccountAnswers,
  writeGuestAnswers,
  type AccountRun,
  type GuestRun,
  type RunMeta,
  type StoredSetup,
} from "@/lib/ranking-boards/run-store";
import {
  buildRunPayload,
  lastCompletedSeason,
  type RunPayload,
  type RunRef,
} from "@/lib/ranking-boards/run-payload";
import { clearGuestCookie, ensureGuestId, readGuestId } from "@/lib/ranking-boards/guest";
import {
  boardEditRefusal,
  boardRefusal,
  checkBoardRoom,
  createRankingBoard,
  findRequestedBoard,
  type BoardRefusal,
} from "@/lib/membership/board-limit";
import { claimRefusal, createRefusal, type BoardUsage } from "@/lib/membership/board-usage";
import { resolveRateLimitActorKey } from "@/lib/rate-limit-actor";
import { headers } from "next/headers";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `canDiscard`: the board could not be written, so the run was kept. The
 * reader may still drop it without saving. */
type Fail = BoardRefusal & { canDiscard?: boolean };

const SAVE_FAILED = "Could not save the board. Your run is kept. Try again.";
const LOAD_FAILED = "Could not load your run. Try again.";
const ANSWER_FAILED = "Could not save that answer. Try again.";
const ALREADY_ANSWERED = "That question has already been answered.";
const LOOKUP_FAILED = "We could not check for your board just now, so nothing was changed. Try again in a moment.";

export type StartRunInput = {
  /** "new" makes a board; "board" runs over an existing one. */
  mode: "new" | "board";
  boardId?: string;
  scope: string;
  includesDefenders?: boolean;
  formatSlug: string;
  sourceSlug?: string | null;
  depth?: number;
  /** For a run over an existing board: re-check from this rank (1 = the top). */
  startRank?: number;
  name?: string;
  /** Replace the board's open run even though it cannot be saved first. */
  discardUnsaved?: boolean;
  /** For "new": the same key on a retry reuses the board already made. */
  requestKey?: string;
};

function defaultBoardName(scope: BoardScope, formatDisplay: string, includesDefenders: boolean): string {
  const what =
    scope === "overall"
      ? includesDefenders
        ? "rankings with IDP"
        : "rankings"
      : scope === "defense"
        ? "defender rankings"
        : `${positionHeading(scope, "singular").toLowerCase()} rankings`;
  return `My ${formatDisplay} ${what}`.slice(0, MAX_BOARD_NAME_LENGTH);
}

async function actorKeyFromHeaders(): Promise<string | null> {
  try {
    return await resolveRateLimitActorKey(
      new Request("https://ffbeacon.internal/ranker", { headers: await headers() }),
    );
  } catch {
    return null;
  }
}

/**
 * Start a run. For a signed-in reader "new" creates a board first; "board"
 * runs over one of their boards. For a guest it (re)starts their one guest
 * board, which a guest is told replaces the board they had.
 */
export async function startRunAction(input: StartRunInput): Promise<{ ok: true; payload: RunPayload } | Fail> {
  // ---- Validate the request's shape before anything else.
  if (!input || typeof input !== "object") return { ok: false, error: "Could not read that." };
  const scopeRaw = String(input.scope ?? "");
  if (!isBoardScope(scopeRaw)) return { ok: false, error: "Pick which players to rank." };
  const scope: BoardScope = scopeRaw;
  const includesDefenders = scope === "overall" && input.includesDefenders === true;
  if (input.mode !== "new" && input.mode !== "board") return { ok: false, error: "Could not read that." };
  if (input.mode === "board" && (typeof input.boardId !== "string" || !UUID_RE.test(input.boardId))) {
    return { ok: false, error: "Could not find that board." };
  }
  if (input.requestKey !== undefined && (typeof input.requestKey !== "string" || !UUID_RE.test(input.requestKey))) {
    return { ok: false, error: "Could not read that." };
  }

  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const supabase = await createClient();
  const admin = createAdminClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const settings = await loadRankingBuilderSettings(admin);

  if (!user && input.mode === "board") {
    return { ok: false, error: "Sign in to build on a saved board." };
  }
  let usage: BoardUsage | null = null;
  // The board an earlier call with this request key made. It takes no new room.
  let madeBoardId: string | null = null;
  const requestKey = user && input.mode === "new" ? (input.requestKey ?? null) : null;
  if (user && input.mode === "new") {
    let made = await findRequestedBoard(supabase, user.id, requestKey);
    if (made === undefined) return { ok: false, error: LOOKUP_FAILED };
    if (!made) {
      const room = await checkBoardRoom(supabase, user.id);
      if (room.ok) usage = room.usage;
      else {
        // The earlier call may have finished between the two reads.
        made = await findRequestedBoard(supabase, user.id, requestKey);
        if (!made) return room.refusal;
      }
    }
    madeBoardId = made ?? null;
  }
  if (user && !usage) {
    const locked = await boardEditRefusal(supabase, user.id);
    if (locked) return locked;
  }
  if (madeBoardId) {
    const run = await loadAccountRun(supabase, madeBoardId).catch(() => undefined);
    if (run === undefined) return { ok: false, error: LOAD_FAILED };
    if (run) return openStartedRun(supabase, run, settings);
  }

  const provenance = await resolveBoardProvenance(supabase, input.formatSlug, null);
  if (!provenance) return { ok: false, error: "Pick a format." };

  // Existing board: ownership first (RLS scopes the read to the owner).
  let initialBoard: string[] = [];
  let initialBreaks: number[] = [];
  let boardName = "";
  let formatSlug = provenance.format.slug;
  let startRank = 1;
  if (input.mode === "board" && user) {
    const { data: board } = await supabase
      .from("user_ranking_boards")
      .select("id, user_id, name, scope, includes_defenders, format_config_id")
      .eq("id", input.boardId!)
      .maybeSingle();
    if (!board || board.user_id !== user.id) return { ok: false, error: "Could not find that board." };
    if (board.scope !== scope || board.includes_defenders !== includesDefenders) {
      return { ok: false, error: "That board ranks a different set of players." };
    }
    // A board that already means a format keeps it (decision 5).
    if (board.format_config_id) {
      const formats = await getActiveFormats(supabase);
      const own = formats.find((f) => f.id === board.format_config_id);
      if (own) formatSlug = own.slug;
    }
    // AN OPEN RUN ON THIS BOARD IS SAVED BEFORE IT IS REPLACED. The upsert
    // below overwrites the board's one run row, and anything answered since
    // that run's last checkpoint (up to checkpointEvery answers) existed only
    // in its log. Flushing first writes those answers into the board, so the
    // new run starts from them, and a second tab starting a run over the first
    // one's board costs the first tab nothing it had already answered. The
    // board rows are read AFTER this, so the new seed includes the flush.
    // A failed read stops here: the upsert below would replace answers that
    // were never saved.
    const openRun = await loadAccountRun(supabase, board.id).catch(() => undefined);
    if (openRun === undefined) return { ok: false, error: LOAD_FAILED };
    // No saved list means the board is not known to hold the last checkpoint.
    const unsaved = openRun !== null && openRun.answers.length > openRun.checkpointCount;
    if (openRun && input.discardUnsaved !== true && (unsaved || openRun.savedBoard === null)) {
      const { saveFailed, boardChange } = await checkpoint(supabase, openRun, openRun.answers, true, settings);
      if (saveFailed) return { ok: false, error: SAVE_FAILED, canDiscard: true };
      // The board was edited by hand: open that run and ask which to keep.
      if (boardChange) {
        return {
          ok: true,
          payload: {
            ...(await buildRunPayload(openRun, settings)),
            boardChange,
            ...(unsaved ? { boardNotice: "new-run" as const } : {}),
          },
        };
      }
    }

    const rows: { player_id: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("user_ranking_board_players")
        .select("player_id")
        .eq("board_id", board.id)
        .order("rank_position", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) return { ok: false, error: "Could not read that board." };
      rows.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    initialBoard = rows.map((r) => r.player_id);
    // Read after the flush above, which can move or remove a tier line.
    const { data: breaksRow, error: breaksError } = await supabase
      .from("user_ranking_boards")
      .select("tier_breaks")
      .eq("id", board.id)
      .maybeSingle();
    if (breaksError) return { ok: false, error: "Could not read that board." };
    initialBreaks = breaksRow?.tier_breaks ?? [];
    boardName = board.name;
    const requested = Number.isInteger(input.startRank) ? (input.startRank as number) : 1;
    startRank = Math.min(Math.max(1, requested), Math.max(1, initialBoard.length));
  }

  const single = isSinglePositionScope(scope);
  const cap = user ? null : single ? settings.guests.capSingle : settings.guests.capMulti;
  const defaultDepth = single ? settings.builder.defaultDepthSingle : settings.builder.defaultDepthMulti;
  const requestedDepth = Number.isInteger(input.depth) ? (input.depth as number) : defaultDepth;
  const depth = cap !== null
    ? cap
    : Math.min(Math.max(1, requestedDepth), settings.builder.maxDepth, MAX_BOARD_PLAYERS);

  // ---- Meter before the seed read.
  const allowed = await claimRateLimitSlot({
    bucket: "ranker-seed",
    max: settings.limits.seedLoadsPerHour,
    windowSeconds: 3600,
  });
  if (!allowed) {
    return { ok: false, error: "You have started a lot of runs in the last hour. Try again shortly." };
  }

  // ---- Seeds.
  const positions = scopePositions(scope, includesDefenders);
  let seed: string[] = [];
  let secondPass: string[] = [];
  let sourceSlug: string | null = null;
  let sourceDisplay: string | null = null;
  let seedNote = "";
  let defenderNote: string | null = null;

  if (isDefenderScope(scope)) {
    const d = await loadDefenderSeed(positions);
    seed = d.players.map((p) => p.playerId);
    defenderNote = d.basisText;
    seedNote = d.basisText;
  } else {
    const offense = await loadOffenseSeed(supabase, {
      formatSlug,
      sourceSlug: typeof input.sourceSlug === "string" ? input.sourceSlug : null,
      positions,
    });
    if (!offense || offense.players.length === 0) {
      if (initialBoard.length === 0) {
        return { ok: false, error: "No rankings to start from for that format and source." };
      }
    }
    seed = offense?.players.map((p) => p.playerId) ?? [];
    sourceSlug = offense?.sourceSlug ?? null;
    sourceDisplay = offense?.sourceDisplay ?? null;
    seedNote = offense?.sourceDisplay
      ? `Starting from ${offense.sourceDisplay}, ${offense.formatDisplay}.${
          offense.fellBack && offense.requestedDisplay
            ? ` ${offense.requestedDisplay} has no rankings for ${offense.formatDisplay}, so this uses ${offense.sourceDisplay}.`
            : ""
        }`
      : `Starting from your board as it stands, ${offense?.formatDisplay ?? ""}.`;
    if (includesDefenders) {
      const d = await loadDefenderSeed(positions.filter((p) => ["DL", "LB", "DB"].includes(p)));
      secondPass = d.players.slice(0, settings.builder.defenderSecondPass).map((p) => p.playerId);
      defenderNote = `After the offensive players, ${secondPass.length} defenders join at the bottom and climb. ${d.basisText}`;
    }
  }
  if (seed.length === 0 && secondPass.length === 0 && initialBoard.length === 0) {
    return { ok: false, error: "There is no one to rank for that choice yet." };
  }

  const formats = await getActiveFormats(supabase);
  const format = formats.find((f) => f.slug === formatSlug) ?? provenance.format;
  const meta: RunMeta = {
    scope,
    includesDefenders,
    formatSlug: format.slug,
    formatDisplay: format.display_name,
    scoringType: format.scoring_type,
    sourceSlug,
    sourceDisplay,
    seedNote,
    defenderNote,
    lastCompletedSeason: await lastCompletedSeason(admin),
    boardName:
      boardName ||
      (typeof input.name === "string" && input.name.trim()
        ? input.name.trim().slice(0, MAX_BOARD_NAME_LENGTH)
        : defaultBoardName(scope, format.display_name, includesDefenders)),
    tiersAllowed: Boolean(user),
  };
  const setup: StoredSetup = {
    seed,
    secondPass,
    initialBoard,
    startRank,
    depth: input.mode === "board" ? Math.max(depth, initialBoard.length) : depth,
    winsBeforePrompt: settings.builder.winsBeforePrompt,
    cap,
    initialBreaks,
    meta,
  };

  // ---- Persist.
  if (user) {
    setup.boardMark = boardMarkOf(initialBoard);
    // Never the request's boardId for "new": that one was not checked.
    let boardId = input.mode === "board" ? input.boardId! : madeBoardId;
    if (usage) {
      const created = await createRankingBoard(user.id, usage, {
        name: meta.boardName,
        scope,
        includesDefenders,
        formatConfigId: format.id,
        seedSourceSlug: sourceSlug,
        requestKey,
      });
      if (!created.ok) {
        if (created.full) return boardRefusal(created.full, createRefusal(created.full));
        return { ok: false, error: "Could not create the board." };
      }
      boardId = created.boardId;
    } else if (input.mode === "board" && boardId) {
      // Record the format a board built before boards remembered one now means.
      await supabase
        .from("user_ranking_boards")
        .update({ format_config_id: format.id, ...(sourceSlug ? { seed_source_slug: sourceSlug } : {}) })
        .eq("id", boardId)
        .is("format_config_id", null);
    }
    const { error: runError } = await admin.from("ranking_builder_runs").upsert(
      {
        user_id: user.id,
        board_id: boardId!,
        setup: setup as unknown as never,
        answers: [] as unknown as never,
        answer_count: 0,
        checkpoint_count: 0,
        updated_at: new Date().toISOString(),
      },
      // A new board's run is never overwritten: a slow first call must not
      // blank the run its retry opened and the reader is answering.
      { onConflict: "board_id", ...(input.mode === "new" ? { ignoreDuplicates: true } : {}) },
    );
    if (runError) return { ok: false, error: "Could not start the run." };
    const run = await loadAccountRun(supabase, boardId!).catch(() => undefined);
    if (run === undefined) return { ok: false, error: LOAD_FAILED };
    if (!run) return { ok: false, error: "Could not start the run." };
    return openStartedRun(supabase, run, settings);
  }

  const guestId = await ensureGuestId();
  const actorKey = await actorKeyFromHeaders();
  const initial = foldRun(setup, []).state;
  const { error: guestError } = await admin.from("ranking_guest_boards").upsert(
    {
      guest_id: guestId,
      actor_key: actorKey,
      name: meta.boardName,
      scope,
      includes_defenders: includesDefenders,
      format_config_id: format.id,
      seed_source_slug: sourceSlug,
      player_ids: boardForFlush(initial),
      left_off_player_ids: [],
      run_setup: setup as unknown as never,
      run_answers: [] as unknown as never,
      answer_count: 0,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "guest_id" },
  );
  if (guestError) return { ok: false, error: "Could not start the run." };
  const run = await loadGuestRun(admin, guestId).catch(() => undefined);
  if (run === undefined) return { ok: false, error: LOAD_FAILED };
  if (!run) return { ok: false, error: "Could not start the run." };
  return { ok: true, payload: await buildRunPayload(run, settings) };
}

/** The answer to a start on a saved board, once its run exists. */
async function openStartedRun(
  supabase: Awaited<ReturnType<typeof createClient>>,
  run: AccountRun,
  settings: Awaited<ReturnType<typeof loadRankingBuilderSettings>>,
): Promise<{ ok: true; payload: RunPayload }> {
  // An empty board becomes its first seed player straight away; write that.
  // The board and run exist by now, so a failure is told on the run's own
  // screen: an error here would read as a run that did not start. A run that
  // has answers keeps its own checkpoints. A retry can reach a board edited
  // since, so the "which version" question is asked now either way.
  const { saveFailed, boardChange } =
    run.answers.length === 0
      ? await checkpointStored(supabase, run, run.answers, true)
      : { saveFailed: undefined, boardChange: (await loadBoardChange(supabase, run).catch(() => null)) ?? undefined };
  revalidatePath("/my-beacon/rankings");
  return {
    ok: true,
    payload: {
      ...(await buildRunPayload(run, settings)),
      ...(saveFailed ? { saveFailed } : {}),
      ...(boardChange ? { boardChange } : {}),
    },
  };
}

/** Load the caller's run for a ref, re-deriving identity. A run on a board is
 * refused while the account is over its board limit, unless `ending`: the call
 * can end the run without writing to the board, and checks before it does. */
async function loadRunFor(ref: RunRef, ending = false): Promise<
  | { ok: true; run: AccountRun; userId: string; supabase: Awaited<ReturnType<typeof createClient>> }
  | { ok: true; run: GuestRun; userId: null; supabase: ReturnType<typeof createAdminClient> }
  | Fail
> {
  if (!ref || typeof ref !== "object") return { ok: false, error: "Could not read that." };
  // Refused for a guest ref too: a suspended account never plays on as a guest.
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (ref.kind === "board") {
    if (!user) return { ok: false, error: "Sign in again to keep building." };
    if (typeof ref.boardId !== "string" || !UUID_RE.test(ref.boardId)) {
      return { ok: false, error: "Could not find that run." };
    }
    const run = await loadAccountRun(supabase, ref.boardId).catch(() => undefined);
    if (run === undefined) return { ok: false, error: LOAD_FAILED };
    if (!run) return { ok: false, error: "Could not find that run." };
    const locked = ending ? null : await boardEditRefusal(supabase, user.id);
    if (locked) return locked;
    return { ok: true, run, userId: user.id, supabase };
  }
  if (ref.kind === "guest") {
    const guestId = await readGuestId();
    if (!guestId) return { ok: false, error: "Your guest board has expired. Start a new one." };
    const admin = createAdminClient();
    const run = await loadGuestRun(admin, guestId).catch(() => undefined);
    if (run === undefined) return { ok: false, error: LOAD_FAILED };
    if (!run) return { ok: false, error: "Your guest board has expired. Start a new one." };
    return { ok: true, run, userId: null, supabase: admin };
  }
  return { ok: false, error: "Could not read that." };
}

/** Store the run's setup (its board mark) unless a newer run has taken the
 * row: a new run starts at no answers, so a late write for `count` misses it. */
async function storeRun(run: AccountRun, count: number, checkpointCount?: number): Promise<void> {
  const admin = createAdminClient();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { error } = await admin
      .from("ranking_builder_runs")
      .update({
        setup: run.setup as unknown as never,
        ...(checkpointCount === undefined ? {} : { checkpoint_count: checkpointCount }),
      })
      .eq("id", run.runId)
      .gte("answer_count", count);
    if (!error) return;
  }
}

/** Record that the board now holds what the run wrote at `count` answers. */
async function stampCheckpoint(run: AccountRun, board: string[], count: number): Promise<void> {
  run.setup.boardMark = boardMarkOf(board);
  run.savedBoard = board;
  await storeRun(run, count, count);
}

/** A write that failed part way left the run's own work on the board. Mark what
 * is there, so the reader is not told they edited it. The checkpoint stays. */
async function adoptBoard(
  supabase: Awaited<ReturnType<typeof createClient>>,
  run: AccountRun,
  count: number,
): Promise<void> {
  try {
    run.setup.boardMark = await readBoardMark(supabase, run.boardId);
    run.savedBoard = null;
    await storeRun(run, count);
  } catch {
    // The database is failing. The next save asks which version to keep.
  }
}

/** Write the board rows when the checkpoint rule says so (account runs).
 * Returns the tier lines the write removed, for the reader to be told, and the
 * difference when a board edited by hand stopped the write. `saveFailed` means
 * the write was due and did not happen. */
async function checkpoint(
  supabase: Awaited<ReturnType<typeof createClient>>,
  run: AccountRun,
  answers: Answer[],
  force: boolean,
  known?: Awaited<ReturnType<typeof loadRankingBuilderSettings>>,
): Promise<{ removedTierBreaks: number[]; boardChange?: BoardChange; saveFailed?: true }> {
  const settings = known ?? (await loadRankingBuilderSettings(createAdminClient()));
  const state = foldRun(run.setup, answers).state;
  const due =
    force ||
    answers.length - run.checkpointCount >= settings.builder.checkpointEvery ||
    state.phase === "done" ||
    state.phase === "finished";
  if (!due) return { removedTierBreaks: [] };
  const board = boardForFlush(state);
  const flushed = await flushAccountBoard(supabase, run.boardId, board, state, {
    tierBreaks: null,
    expectedMark: run.setup.boardMark ?? null,
    savedBoard: run.savedBoard,
  });
  if (flushed.ok) await stampCheckpoint(run, board, answers.length);
  else if (flushed.wrote) await adoptBoard(supabase, run, answers.length);
  return {
    removedTierBreaks: flushed.removedTierBreaks,
    ...(flushed.changed ? { boardChange: flushed.changed } : {}),
    ...(!flushed.ok && !flushed.changed ? { saveFailed: true as const } : {}),
  };
}

/** checkpoint for an answer or undo that is already stored: a failed read is
 * reported like a failed write, never as a refusal of the answer. */
async function checkpointStored(
  ...args: Parameters<typeof checkpoint>
): ReturnType<typeof checkpoint> {
  try {
    return await checkpoint(...args);
  } catch {
    return { removedTierBreaks: [], saveFailed: true };
  }
}

export type SaveResult =
  | { ok: true; boardId: string | null; removedTierBreaks?: number[]; boardChange?: BoardChange }
  | Fail;

export type AnswerResult =
  | {
      ok: true;
      count: number;
      /** Tier lines a checkpoint removed because the board ended before them. */
      removedTierBreaks?: number[];
      /** Set when the board was edited by hand, so nothing was written to it. */
      boardChange?: BoardChange;
      /** The answer is stored, but the board write it was due did not happen. */
      saveFailed?: true;
      /** With the "tiers" answer: the lines the tier pass starts from. */
      initialBreaks?: number[];
    }
  | (BoardRefusal & { answers?: Answer[] });

/**
 * Append one answer. Checked against the server's own fold of the log: the
 * pair the reader saw must be the pair the log says is open, a rank must be
 * above the player's current spot, and a guest cannot extend past the cap
 * (the cap is in the server-written setup). On any refusal the current log is
 * returned so the page can resync instead of drifting.
 */
export async function answerAction(input: {
  ref: RunRef;
  expected: number;
  answer: unknown;
  pair: [string, string | null] | null;
}): Promise<AnswerResult> {
  const answer = parseAnswer(input?.answer);
  if (!answer || !Number.isInteger(input?.expected)) return { ok: false, error: "Could not read that answer." };
  const pair =
    Array.isArray(input.pair) &&
    typeof input.pair[0] === "string" &&
    (input.pair[1] === null || typeof input.pair[1] === "string")
      ? ([input.pair[0], input.pair[1]] as [string, string | null])
      : null;

  const loaded = await loadRunFor(input.ref);
  if (!loaded.ok) return loaded;
  const { run } = loaded;
  if (run.count !== input.expected) {
    return { ok: false, error: ALREADY_ANSWERED, answers: run.answers };
  }

  const settings = await loadRankingBuilderSettings(createAdminClient());
  const allowed = await claimRateLimitSlot({
    bucket: "ranker-answer",
    max: settings.limits.answersPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) return { ok: false, error: "That was fast. Wait a moment and answer again.", answers: run.answers };

  const verdict = validateAnswer(run.setup, run.answers, answer, pair);
  if (!verdict.ok) return { ok: false, error: verdict.reason, answers: run.answers };
  const next = [...run.answers, answer];

  if (run.kind === "board") {
    const supabase = loaded.supabase as Awaited<ReturnType<typeof createClient>>;
    const written = await writeAccountAnswers(
      createAdminClient(),
      run,
      next,
      run.count,
      undefined,
      answer.a === "tiers" ? run.setup : undefined,
    );
    if (written === "failed") return { ok: false, error: ANSWER_FAILED, answers: run.answers };
    if (written === "lost") {
      const fresh = await loadAccountRun(supabase, run.boardId).catch(() => null);
      return { ok: false, error: ALREADY_ANSWERED, answers: fresh?.answers };
    }
    return {
      ok: true,
      count: next.length,
      ...(answer.a === "tiers" ? { initialBreaks: run.setup.initialBreaks } : {}),
      ...(await checkpointStored(supabase, run, next, false, settings)),
    };
  }

  const state = verdict.state;
  const written = await writeGuestAnswers(
    loaded.supabase as ReturnType<typeof createAdminClient>,
    run,
    next,
    run.count,
    boardForFlush(state),
    state.leftOff,
  );
  if (written === "failed") return { ok: false, error: ANSWER_FAILED, answers: run.answers };
  if (written === "lost") {
    const fresh = await loadGuestRun(createAdminClient(), run.guestId).catch(() => null);
    return { ok: false, error: ALREADY_ANSWERED, answers: fresh?.answers };
  }
  return { ok: true, count: next.length };
}

/** Undo pops the last answer. */
export async function undoAction(input: { ref: RunRef; expected: number }): Promise<AnswerResult> {
  if (!Number.isInteger(input?.expected)) return { ok: false, error: "Could not read that." };
  const loaded = await loadRunFor(input.ref);
  if (!loaded.ok) return loaded;
  const { run } = loaded;
  if (run.count !== input.expected || run.answers.length === 0) {
    return { ok: false, error: "Nothing to undo.", answers: run.answers };
  }
  const settings = await loadRankingBuilderSettings(createAdminClient());
  const allowed = await claimRateLimitSlot({
    bucket: "ranker-answer",
    max: settings.limits.answersPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) return { ok: false, error: "That was fast. Wait a moment and try again.", answers: run.answers };
  const next = run.answers.slice(0, -1);
  if (run.kind === "board") {
    const supabase = loaded.supabase as Awaited<ReturnType<typeof createClient>>;
    const written = await writeAccountAnswers(
      createAdminClient(),
      run,
      next,
      run.count,
      Math.min(run.checkpointCount, next.length),
    );
    if (written !== "saved") {
      // A failed write left the log as it was, so the page is put back to it.
      return { ok: false, error: "Could not undo. Try again.", ...(written === "failed" ? { answers: run.answers } : {}) };
    }
    const saved =
      next.length < run.checkpointCount
        ? await checkpointStored(supabase, { ...run, checkpointCount: next.length }, next, true, settings)
        : { removedTierBreaks: [] };
    return { ok: true, count: next.length, ...saved };
  }
  const state = foldRun(run.setup, next).state;
  const written = await writeGuestAnswers(
    loaded.supabase as ReturnType<typeof createAdminClient>,
    run,
    next,
    run.count,
    boardForFlush(state),
    state.leftOff,
  );
  if (written !== "saved") {
    return { ok: false, error: "Could not undo. Try again.", ...(written === "failed" ? { answers: run.answers } : {}) };
  }
  return { ok: true, count: next.length };
}

/** Save and stop: write the board as it stands. The run stays, so the reader
 * can pick up at the next question later. */
export async function stopAction(ref: RunRef): Promise<SaveResult> {
  const loaded = await loadRunFor(ref);
  if (!loaded.ok) return loaded;
  const { run } = loaded;
  if (run.kind === "guest") return { ok: true, boardId: null };
  const supabase = loaded.supabase as Awaited<ReturnType<typeof createClient>>;
  const { saveFailed, ...saved } = await checkpoint(supabase, run, run.answers, true);
  if (saveFailed) return { ok: false, error: SAVE_FAILED };
  revalidatePath("/my-beacon/rankings");
  return { ok: true, boardId: run.boardId, ...saved };
}

/**
 * Finish: write the board, the tier lines the tier pass drew, and close the
 * run. A guest's board is already written; a guest run is closed by claiming
 * it or by the cleanup job.
 */
export async function finishAction(ref: RunRef): Promise<SaveResult> {
  const loaded = await loadRunFor(ref);
  if (!loaded.ok) return loaded;
  const { run } = loaded;
  if (run.kind === "guest") return { ok: true, boardId: null };
  const supabase = loaded.supabase as Awaited<ReturnType<typeof createClient>>;
  const state = foldRun(run.setup, run.answers).state;
  if (state.phase !== "done" && state.phase !== "finished") {
    return { ok: false, error: "The run is not finished yet." };
  }
  // Only a tier pass replaces the lines. Without one the stored lines win, and
  // any past the end of the board is removed and reported.
  const drew = run.answers.some((a) => a.a === "tiers");
  const flushed = await flushAccountBoard(supabase, run.boardId, boardForFlush(state), state, {
    tierBreaks: drew ? state.tierPass.breaks : null,
    expectedMark: run.setup.boardMark ?? null,
    savedBoard: run.savedBoard,
  });
  if (flushed.wrote) await adoptBoard(supabase, run, run.answers.length);
  // The run stays open until the reader says which version to keep.
  if (flushed.changed) return { ok: true, boardId: run.boardId, boardChange: flushed.changed };
  if (!flushed.ok) return { ok: false, error: "Could not save the board. Try again." };
  // The board is saved either way, so a run that will not delete is only logged.
  const { error: endError } = await supabase.from("ranking_builder_runs").delete().eq("id", run.runId);
  if (endError) console.error("[ranker] end finished run failed", endError.code, endError.message);
  revalidatePath("/my-beacon/rankings");
  return { ok: true, boardId: run.boardId, removedTierBreaks: flushed.removedTierBreaks };
}

/** Start over: drop the run (and, for a guest, the guest board with it). An
 * account board gets any answers since the last checkpoint first. A board edited
 * by hand since then is not written: the run stays and the reader is asked.
 * A write that fails keeps the run too; `anyway` drops it without writing. */
export async function discardRunAction(
  ref: RunRef,
  anyway?: boolean,
): Promise<{ ok: true; boardChange?: BoardChange } | Fail> {
  const loaded = await loadRunFor(ref, true);
  if (!loaded.ok) return loaded;
  const { run } = loaded;
  if (run.kind === "board") {
    const supabase = loaded.supabase as Awaited<ReturnType<typeof createClient>>;
    // Nothing new to save, on a board known to hold the last save, means
    // nothing to write over it.
    if (anyway !== true && (run.answers.length > run.checkpointCount || run.savedBoard === null)) {
      const locked = await boardEditRefusal(supabase, loaded.userId!);
      if (locked) return { ...locked, canDiscard: true };
      const { saveFailed, boardChange } = await checkpoint(supabase, run, run.answers, true);
      if (saveFailed) return { ok: false, error: SAVE_FAILED, canDiscard: true };
      if (boardChange) return { ok: true, boardChange };
    }
    const { error } = await supabase.from("ranking_builder_runs").delete().eq("id", run.runId);
    // `canDiscard` again keeps the "without saving" button the reader pressed.
    return error
      ? { ok: false, error: "Could not end the run. Try again.", ...(anyway === true ? { canDiscard: true } : {}) }
      : { ok: true };
  }
  const { error } = await (loaded.supabase as ReturnType<typeof createAdminClient>)
    .from("ranking_guest_boards")
    .delete()
    .eq("id", run.guestBoardId);
  return error ? { ok: false, error: "Could not end the run. Try again." } : { ok: true };
}

/**
 * Answer "which version of this board do you want to keep?". "board" ends the
 * run and leaves the edited board alone. "ranker" writes the run's list over it
 * and the run carries on. `shownMark` is the version of the board the reader was
 * asked about: a board edited since is not written, and they are asked again.
 */
export async function resolveBoardChangeAction(
  ref: RunRef,
  keep: "board" | "ranker",
  shownMark?: string,
): Promise<{ ok: true; removedTierBreaks?: number[]; boardChange?: BoardChange } | Fail> {
  if (keep !== "board" && keep !== "ranker") return { ok: false, error: "Could not read that." };
  if (keep === "ranker" && !(typeof shownMark === "string" && /^[0-9a-f]{64}$/.test(shownMark))) {
    return { ok: false, error: "Could not read that." };
  }
  const loaded = await loadRunFor(ref, keep === "board");
  if (!loaded.ok) return loaded;
  const { run } = loaded;
  if (run.kind !== "board") return { ok: false, error: "Could not read that." };
  const settings = await loadRankingBuilderSettings(createAdminClient());
  const allowed = await claimRateLimitSlot({
    bucket: "ranker-answer",
    max: settings.limits.answersPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) return { ok: false, error: "That was fast. Wait a moment and try again." };
  const supabase = loaded.supabase as Awaited<ReturnType<typeof createClient>>;

  if (keep === "board") {
    const { error } = await supabase.from("ranking_builder_runs").delete().eq("id", run.runId);
    return error ? { ok: false, error: "Could not end the run. Try again." } : { ok: true };
  }

  const state = foldRun(run.setup, run.answers).state;
  const board = boardForFlush(state);
  // A board still at the run's mark (an earlier try that failed part way) holds
  // nothing of the reader's. Otherwise it must be the one they were shown.
  const current = await readBoardMark(supabase, run.boardId);
  const flushed = await flushAccountBoard(supabase, run.boardId, board, state, {
    tierBreaks: null,
    expectedMark: current === run.setup.boardMark ? current : shownMark!,
    savedBoard: run.savedBoard,
  });
  if (flushed.changed) return { ok: true, boardChange: flushed.changed };
  if (!flushed.ok) {
    if (flushed.wrote) await adoptBoard(supabase, run, run.answers.length);
    return { ok: false, error: "Could not save the board. Try again." };
  }
  await stampCheckpoint(run, board, run.answers.length);
  revalidatePath("/my-beacon/rankings");
  return { ok: true, removedTierBreaks: flushed.removedTierBreaks };
}

/** The board limit, as told to someone whose guest board is waiting. */
async function claimLimitRefusal(usage: BoardUsage): Promise<BoardRefusal> {
  const { guests } = await loadRankingBuilderSettings(createAdminClient());
  return boardRefusal(usage, claimRefusal(usage, guests.retentionHours));
}

/**
 * Carry a guest board into the signed-in account (plan section 8): one step,
 * after sign-in, triggered by the tool page seeing ?claim=1. The guest row
 * becomes a normal board (and, if the run was unfinished, a normal run with
 * the guest cap lifted and tiers allowed), then the guest row and cookie go.
 *
 * A cookie with no guest board behind it (already claimed, or expired) is a
 * no-op, never an error.
 */
export async function claimGuestBoardAction(): Promise<
  { ok: true; boardId: string | null } | Fail
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  const guestId = await readGuestId();
  if (!guestId) return { ok: true, boardId: null };

  const admin = createAdminClient();
  const { data: guest, error: guestError } = await admin
    .from("ranking_guest_boards")
    .select(
      "id, name, scope, includes_defenders, format_config_id, seed_source_slug, player_ids, left_off_player_ids, run_setup, run_answers, answer_count",
    )
    .eq("guest_id", guestId)
    .maybeSingle();
  // A failed read keeps the cookie, which is the only way back to the board.
  if (guestError) return { ok: false, error: "Could not save your board. Try again." };
  if (!guest) {
    await clearGuestCookie();
    return { ok: true, boardId: null };
  }
  // COPY FIRST, VERIFY, THEN TAKE THE GUEST ROW. The guest row used to be
  // deleted before the copy, so a failed insert (a player row the players
  // table no longer holds, a transient error) lost the reader's whole board
  // with nothing left to retry from. Now the guest row is only removed once
  // the board, its rows and its run all exist. Two tabs landing on ?claim=1 at
  // once both copy; the delete below decides which copy survives, and the
  // loser removes its own (the board's rows and run cascade with it).

  // At the board limit nothing is copied, and the guest board stays as it is.
  // A second tab may have saved this guest board since it was read above, and
  // taken the last place. Then there is nothing left to make room for.
  const refused = async (refusal: Fail) => {
    const { data: still, error } = await admin
      .from("ranking_guest_boards")
      .select("id")
      .eq("id", guest.id)
      .maybeSingle();
    if (still || error) return refusal;
    await clearGuestCookie();
    return { ok: true as const, boardId: null };
  };
  const room = await checkBoardRoom(supabase, user.id);
  if (!room.ok) return refused(room.usage ? await claimLimitRefusal(room.usage) : room.refusal);

  const made = await createRankingBoard(user.id, room.usage, {
    name: guest.name,
    scope: guest.scope,
    includesDefenders: guest.includes_defenders,
    formatConfigId: guest.format_config_id,
    seedSourceSlug: guest.seed_source_slug,
    leftOffPlayerIds: guest.left_off_player_ids ?? [],
  });
  if (!made.ok) {
    return made.full
      ? refused(await claimLimitRefusal(made.full))
      : { ok: false, error: "Could not save your board. Try again." };
  }
  const created = { id: made.boardId };

  const order = (guest.player_ids ?? []).slice(0, MAX_BOARD_PLAYERS);
  if (order.length > 0) {
    const nowIso = new Date().toISOString();
    const { error: rowsError } = await supabase.from("user_ranking_board_players").insert(
      order.map((playerId, index) => ({
        board_id: created.id,
        player_id: playerId,
        rank_position: index + 1,
        updated_at: nowIso,
      })),
    );
    if (rowsError) {
      await supabase.from("user_ranking_boards").delete().eq("id", created.id);
      return { ok: false, error: "Could not save your board. Try again." };
    }
  }

  // An unfinished run comes along, so the reader continues where they stopped,
  // now without the guest cap and with tiers.
  const setup = parseStoredSetup(guest.run_setup);
  if (setup) {
    const answers = parseAnswerLog(guest.run_answers).slice(0, guest.answer_count);
    const state = foldRun(setup, answers).state;
    if (state.phase !== "finished") {
      const accountSetup: StoredSetup = {
        ...setup,
        cap: null,
        boardMark: boardMarkOf(order),
        meta: { ...setup.meta, tiersAllowed: true },
      };
      const { error: runError } = await admin.from("ranking_builder_runs").insert({
        user_id: user.id,
        board_id: created.id,
        setup: accountSetup as unknown as never,
        answers: answers as unknown as never,
        answer_count: answers.length,
        checkpoint_count: answers.length,
      });
      if (runError) {
        // Without the run the reader would land on a half-built board with no
        // way to continue it. Undo the copy; the guest board is untouched.
        await supabase.from("user_ranking_boards").delete().eq("id", created.id);
        return { ok: false, error: "Could not save your board. Try again." };
      }
    }
  }

  // The copy is complete. Now take the guest row, guarded on the answer count
  // the copy was made from, so a guest answer that landed in between is not
  // lost to a stale copy.
  const { data: taken, error: takeError } = await admin
    .from("ranking_guest_boards")
    .delete()
    .eq("id", guest.id)
    .eq("answer_count", guest.answer_count)
    .select("id");
  if (takeError) {
    // The copy is whole and the guest row is still there. Keep the copy and
    // drop the cookie, so the reader has their board and the orphaned guest
    // row expires through the cleanup job instead of being claimed twice.
    await clearGuestCookie();
    revalidatePath("/my-beacon/rankings");
    return { ok: true, boardId: created.id };
  }
  if ((taken?.length ?? 0) !== 1) {
    // Either another tab claimed it first, or the guest board changed since it
    // was read. Our copy is not the one that counts either way.
    await supabase.from("user_ranking_boards").delete().eq("id", created.id);
    const { data: still } = await admin
      .from("ranking_guest_boards")
      .select("id")
      .eq("id", guest.id)
      .maybeSingle();
    if (still) return { ok: false, error: "Your board changed while it was being saved. Try again." };
    await clearGuestCookie();
    return { ok: true, boardId: null };
  }

  await clearGuestCookie();
  revalidatePath("/my-beacon/rankings");
  return { ok: true, boardId: created.id };
}
