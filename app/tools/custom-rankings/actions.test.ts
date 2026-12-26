/**
 * Beacon Ranker's writes to a saved board, against a small in-memory database:
 * a board edited by hand is never written over without asking, and saving
 * without the tier pass keeps the board's tier lines.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Answer } from "@/lib/ranking-boards/builder";

const USER = "00000000-0000-4000-8000-000000000001";
const BOARD = "00000000-0000-4000-8000-0000000000b1";
const RUN = "00000000-0000-4000-8000-0000000000f1";
const p = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
/** Set to make the player upsert fail, or to run a save just after the rows are read. */
let failUpsert = false;
let afterRowsRead: (() => void) | null = null;
/** Set to make a single row read of the board fail. */
let failBoardRead = false;
/** The database's answer to a board insert, a failed guest read and a failed run delete. */
let insertError: { message: string } | null = null;
let failGuestRead = false;
let failDelete = false;
const clearGuestCookie = vi.fn(async () => {});

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const orders: string[] = [];
  let op: "select" | "update" | "delete" = "select";
  let patch: Row = {};
  let counting = false;
  const run = () => {
    const rows = tables[table].filter((r) => filters.every((f) => f(r)));
    if (op === "update") rows.forEach((r) => Object.assign(r, structuredClone(patch)));
    if (op === "delete") tables[table] = tables[table].filter((r) => !rows.includes(r));
    const sorted = [...rows].sort((a, b) => {
      for (const key of orders) {
        if (a[key] !== b[key]) return (a[key] as number) < (b[key] as number) ? -1 : 1;
      }
      return 0;
    });
    return structuredClone(sorted);
  };
  const q = {
    select: (_columns?: string, opts?: { head?: boolean }) => ((counting = opts?.head === true), q),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
    gte: (k: string, v: number) => (filters.push((r) => (r[k] as number) >= v), q),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
    order: (k: string) => (orders.push(k), q),
    range: (from: number, to: number) => {
      const data = run().slice(from, to + 1);
      const hook = afterRowsRead;
      afterRowsRead = null;
      hook?.();
      return Promise.resolve({ data, error: null });
    },
    insert: () => ({
      select: () => ({ single: async () => ({ data: null, error: insertError }) }),
    }),
    maybeSingle: () =>
      (failBoardRead && table === "user_ranking_boards") ||
      (failGuestRead && table === "ranking_guest_boards")
        ? Promise.resolve({ data: null, error: { message: "no" } })
        : Promise.resolve({ data: run()[0] ?? null, error: null }),
    update: (next: Row) => ((op = "update"), (patch = next), q),
    delete: () => ((op = "delete"), q),
    upsert: (rows: Row | Row[]) => {
      if (failUpsert) return Promise.resolve({ error: { message: "no" } });
      // The start action upserts the one run row for a board.
      if (!Array.isArray(rows)) {
        const found = tables[table].find((r) => r.board_id === rows.board_id);
        if (found) Object.assign(found, structuredClone(rows));
        return Promise.resolve({ error: null });
      }
      for (const row of rows) {
        const found = tables[table].find(
          (r) => r.board_id === row.board_id && r.player_id === row.player_id,
        );
        if (found) Object.assign(found, row);
        else tables[table].push({ id: `row-${row.player_id}`, ...row });
      }
      return Promise.resolve({ error: null });
    },
    then: (resolve: (v: { data: Row[]; count: number | null; error: unknown }) => unknown) => {
      if (failDelete && op === "delete") return resolve({ data: [], count: null, error: { message: "no" } });
      const data = run();
      return resolve({ data, count: counting ? data.length : null, error: null });
    },
  };
  return q;
}

const client = {
  from: (table: string) => query(table),
  auth: { getUser: async () => ({ data: { user: { id: USER } } }) },
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => client,
  createAdminClient: () => client,
  createCachedReadClient: () => client,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, unstable_cache: (f: unknown) => f }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
let checkpointEvery = 25;
vi.mock("@/lib/ranking-boards/settings", () => ({
  loadRankingBuilderSettings: async () => ({
    builder: { checkpointEvery },
    guests: { retentionHours: 48 },
    limits: { answersPerMinute: 100 },
  }),
}));
vi.mock("@/lib/ranking-boards/guest", () => ({
  readGuestId: async () => "guest",
  ensureGuestId: async () => "guest",
  clearGuestCookie: () => clearGuestCookie(),
}));
vi.mock("@/lib/ranking-boards/provenance", () => ({
  resolveBoardProvenance: async () => ({ format: { slug: "f" } }),
}));
vi.mock("@/lib/ranking-boards/seed", () => ({
  loadOffenseSeed: async () => ({ players: [{ playerId: p(1) }], formatDisplay: "F" }),
  loadDefenderSeed: async () => ({ players: [] }),
}));
vi.mock("@/lib/source", () => ({ getActiveFormats: async () => [] }));
vi.mock("@/lib/ranking-boards/run-payload", () => ({
  buildRunPayload: async (run: { answers: unknown }) => ({ answers: run.answers }),
  lastCompletedSeason: async () => 2025,
}));

import {
  answerAction,
  claimGuestBoardAction,
  discardRunAction,
  finishAction,
  resolveBoardChangeAction,
  startRunAction,
  stopAction,
  undoAction,
} from "./actions";
import { boardMarkOf, loadAccountRun, loadBoardChange } from "@/lib/ranking-boards/run-store";

const ref = { kind: "board", boardId: BOARD } as const;
const keepAll: Answer[] = [{ a: "keep" }, { a: "keep" }, { a: "keep" }];
const start = [p(1), p(2), p(3), p(4)];

const boardIds = () =>
  [...tables.user_ranking_board_players]
    .sort((a, b) => (a.rank_position as number) - (b.rank_position as number))
    .map((r) => r.player_id);
const setBoard = (ids: string[]) => {
  tables.user_ranking_board_players = ids.map((id, i) => ({
    id: `row-${id}`,
    board_id: BOARD,
    player_id: id,
    rank_position: i + 1,
  }));
};
const runRow = () => tables.ranking_builder_runs[0];

/** A run over a four player board, with `answers` not yet checkpointed. */
function seed(answers: Answer[], opts: { mark?: boolean; checkpoint?: number } = {}) {
  tables = {
    ranking_builder_runs: [
      {
        id: RUN,
        board_id: BOARD,
        answers,
        answer_count: answers.length,
        checkpoint_count: opts.checkpoint ?? 0,
        setup: {
          seed: [],
          secondPass: [],
          initialBoard: start,
          startRank: 1,
          depth: 4,
          winsBeforePrompt: 3,
          cap: null,
          initialBreaks: [2],
          meta: { scope: "overall" },
          ...(opts.mark === false ? {} : { boardMark: boardMarkOf(start) }),
        },
      },
    ],
    user_ranking_boards: [
      {
        id: BOARD,
        user_id: USER,
        name: "Mine",
        scope: "overall",
        includes_defenders: false,
        tier_breaks: [2],
        left_off_player_ids: [],
        tiers_enabled: false,
        updated_at: "t0",
      },
    ],
    user_ranking_board_players: [],
  };
  setBoard(start);
}

const edited = [p(3), p(1), p(2), p(4), p(5)];
const difference = {
  boardMark: boardMarkOf(edited),
  counts: { added: 1, removed: 0, reordered: true },
};

beforeEach(() => {
  failUpsert = false;
  failBoardRead = false;
  failGuestRead = false;
  failDelete = false;
  insertError = null;
  clearGuestCookie.mockClear();
  afterRowsRead = null;
  checkpointEvery = 25;
  seed(keepAll);
});

describe("saving without the tier pass", () => {
  it("keeps the board's tier lines and leaves hidden tiers hidden", async () => {
    seed([...keepAll, { a: "tiers_done" }]);
    const r = await finishAction(ref);
    expect(r).toMatchObject({ ok: true, removedTierBreaks: [] });
    expect(tables.user_ranking_boards[0]).toMatchObject({ tier_breaks: [2], tiers_enabled: false });
    expect(tables.ranking_builder_runs).toEqual([]);
  });

  it("keeps lines changed by hand during the run", async () => {
    seed([...keepAll, { a: "tiers_done" }]);
    tables.user_ranking_boards[0].tier_breaks = [1, 3];
    await finishAction(ref);
    expect(tables.user_ranking_boards[0].tier_breaks).toEqual([1, 3]);
  });
});

describe("a board edited by hand", () => {
  beforeEach(() => setBoard(edited));

  it.each([
    ["stop", () => stopAction(ref)],
    ["start a different run", () => discardRunAction(ref)],
  ])("is not written over on %s, and the run stays", async (_name, act) => {
    expect(await act()).toMatchObject({ ok: true, boardChange: difference });
    expect(boardIds()).toEqual(edited);
    expect(tables.ranking_builder_runs).toHaveLength(1);
  });

  it("is not written over on finish", async () => {
    seed([...keepAll, { a: "tiers_done" }]);
    setBoard(edited);
    expect(await finishAction(ref)).toMatchObject({ ok: true, boardChange: difference });
    expect(boardIds()).toEqual(edited);
    expect(tables.ranking_builder_runs).toHaveLength(1);
  });

  it("is noticed on a run started before the mark existed", async () => {
    seed(keepAll, { mark: false, checkpoint: 3 });
    setBoard(edited);
    const run = await loadAccountRun(client as never, BOARD);
    expect(await loadBoardChange(client as never, run!)).toEqual(difference);
  });

  it("start over with nothing new to save just ends the run", async () => {
    seed(keepAll, { checkpoint: 3 });
    setBoard(edited);
    expect(await discardRunAction(ref)).toEqual({ ok: true });
    expect(boardIds()).toEqual(edited);
    expect(tables.ranking_builder_runs).toEqual([]);
  });

  it("stays as edited when the reader keeps it", async () => {
    expect(await resolveBoardChangeAction(ref, "board")).toEqual({ ok: true });
    expect(boardIds()).toEqual(edited);
    expect(tables.ranking_builder_runs).toEqual([]);
  });

  it("takes the Ranker's list when the reader chooses it, and stops asking", async () => {
    expect(await resolveBoardChangeAction(ref, "ranker", difference.boardMark)).toMatchObject({
      ok: true,
    });
    expect(boardIds()).toEqual(start);
    expect(runRow().checkpoint_count).toBe(3);
    expect(await stopAction(ref)).not.toHaveProperty("boardChange");
  });
});

describe("a board edited by hand, from the other ways in", () => {
  it("does not write over a second edit made before the reader chose", async () => {
    setBoard(edited);
    const again = [...edited, p(6), p(7)];
    setBoard(again);
    expect(await resolveBoardChangeAction(ref, "ranker", difference.boardMark)).toEqual({
      ok: true,
      boardChange: {
        boardMark: boardMarkOf(again),
        counts: { added: 3, removed: 0, reordered: true },
      },
    });
    expect(boardIds()).toEqual(again);
  });

  it("refuses the Ranker's list without the mark that was shown", async () => {
    setBoard(edited);
    expect(await resolveBoardChangeAction(ref, "ranker")).toMatchObject({ ok: false });
    expect(boardIds()).toEqual(edited);
  });

  it("stores the answer and asks when a checkpoint meets the edit", async () => {
    checkpointEvery = 1;
    seed([{ a: "keep" }]);
    setBoard(edited);
    const r = await answerAction({ ref, expected: 1, answer: { a: "keep" }, pair: [p(3), p(2)] });
    expect(r).toMatchObject({ ok: true, count: 2, boardChange: difference });
    expect(runRow().answer_count).toBe(2);
    expect(boardIds()).toEqual(edited);
  });

  it("asks on an undo past the last save, counting against that save", async () => {
    seed(keepAll, { checkpoint: 3 });
    setBoard(edited);
    expect(await undoAction({ ref, expected: 3 })).toMatchObject({
      ok: true,
      count: 2,
      boardChange: difference,
    });
    expect(boardIds()).toEqual(edited);
  });

  it("opens the earlier run when a new one is started over unsaved answers", async () => {
    setBoard(edited);
    const r = await startRunAction({
      mode: "board",
      boardId: BOARD,
      scope: "overall",
      formatSlug: "f",
    });
    expect(r).toMatchObject({
      ok: true,
      payload: { answers: keepAll, boardChange: difference, boardNotice: "new-run" },
    });
    expect(boardIds()).toEqual(edited);
    expect(runRow().answer_count).toBe(3);
  });

  it("catches an edit saved between the check and the write", async () => {
    afterRowsRead = () => {
      setBoard(edited);
      tables.user_ranking_boards[0].updated_at = "t1";
    };
    expect(await stopAction(ref)).toMatchObject({ ok: true, boardChange: difference });
    expect(boardIds()).toEqual(edited);
  });
});

describe("a tier pass and a failed write", () => {
  it("writes the lines a real tier pass drew", async () => {
    seed([...keepAll, { a: "tiers" }, { a: "tier", yes: true }, { a: "tiers_done" }]);
    expect(await finishAction(ref)).toMatchObject({ ok: true });
    // The pass starts from the line after rank 2 and draws one after rank 1.
    expect(tables.user_ranking_boards[0]).toMatchObject({ tier_breaks: [1, 2], tiers_enabled: true });
  });

  it("is not reported later as the reader's own edit", async () => {
    seed([{ a: "prefer" }, { a: "leave" }]);
    failUpsert = true;
    await stopAction(ref);
    expect(boardIds()).toEqual([p(1), p(2), p(4)]);
    expect(runRow().checkpoint_count).toBe(0);
    failUpsert = false;
    expect(await stopAction(ref)).not.toHaveProperty("boardChange");
    expect(boardIds()).toEqual([p(2), p(1), p(4)]);
  });

  it("repairs a half written board before starting over", async () => {
    seed(keepAll, { checkpoint: 3 });
    setBoard(edited);
    failUpsert = true;
    expect(await resolveBoardChangeAction(ref, "ranker", difference.boardMark)).toMatchObject({
      ok: false,
    });
    expect(boardIds()).toEqual([p(3), p(1), p(2), p(4)]);
    failUpsert = false;
    expect(await discardRunAction(ref)).toEqual({ ok: true });
    expect(boardIds()).toEqual(start);
    expect(tables.ranking_builder_runs).toEqual([]);
  });

  it("changes nothing when the board cannot be read", async () => {
    seed([...keepAll, { a: "tiers_done" }]);
    tables.user_ranking_boards = [];
    expect(await finishAction(ref)).toMatchObject({ ok: false });
    expect(boardIds()).toEqual(start);
    expect(tables.ranking_builder_runs).toHaveLength(1);
  });
});

describe("a board nobody edited", () => {
  it("is saved, and its own save does not count as a hand edit", async () => {
    seed([{ a: "keep" }, { a: "prefer" }]);
    expect(await stopAction(ref)).not.toHaveProperty("boardChange");
    expect(boardIds()).toEqual([p(1), p(3), p(2), p(4)]);
    expect((runRow().setup as { boardMark: string }).boardMark).toBe(boardMarkOf(boardIds() as string[]));
    expect(await stopAction(ref)).not.toHaveProperty("boardChange");
  });

  it("a rename or community switch is not a hand edit", async () => {
    Object.assign(tables.user_ranking_boards[0], { name: "New name", community_opt_out: true });
    expect(await stopAction(ref)).not.toHaveProperty("boardChange");
  });
});

describe("a board that cannot be written", () => {
  beforeEach(() => {
    failUpsert = true;
  });

  it("does not say saved on save and stop", async () => {
    expect(await stopAction(ref)).toEqual({
      ok: false,
      error: "Could not save the board. Your run is kept. Try again.",
    });
  });

  it("keeps the run on start over, until the reader drops it unsaved", async () => {
    expect(await discardRunAction(ref)).toMatchObject({ ok: false, canDiscard: true });
    expect(runRow().answer_count).toBe(3);
    expect(await discardRunAction(ref, true)).toEqual({ ok: true });
    expect(tables.ranking_builder_runs).toEqual([]);
  });

  it("does not replace an open run with a new one", async () => {
    const r = await startRunAction({ mode: "board", boardId: BOARD, scope: "overall", formatSlug: "f" });
    expect(r).toMatchObject({ ok: false, canDiscard: true });
    expect(runRow().answers).toEqual(keepAll);
  });

  it("stores an answer and says the board was not saved", async () => {
    checkpointEvery = 1;
    seed([{ a: "prefer" }]);
    const r = await answerAction({ ref, expected: 1, answer: { a: "leave" }, pair: [p(3), p(1)] });
    expect(r).toMatchObject({ ok: true, count: 2, saveFailed: true });
    expect(runRow().answer_count).toBe(2);
  });

  it("changes nothing when the board's tier lines cannot be read", async () => {
    failUpsert = false;
    failBoardRead = true;
    seed([{ a: "keep" }, { a: "prefer" }]);
    expect(await stopAction(ref)).toMatchObject({ ok: false });
    expect(boardIds()).toEqual(start);
    expect(tables.user_ranking_boards[0].tier_breaks).toEqual([2]);
  });
});

describe("an account at its board limit", () => {
  beforeEach(() => {
    const one = tables.user_ranking_boards[0];
    tables.user_ranking_boards = Array.from({ length: 50 }, (_, i) => ({ ...one, id: `board-${i}` }));
  });

  it("is told so before a new run makes a board", async () => {
    expect(await startRunAction({ mode: "new", scope: "overall", formatSlug: "f" })).toEqual({
      ok: false,
      error: "You can keep 50 boards. Delete one on My Rankings to make room.",
    });
    expect(tables.user_ranking_boards).toHaveLength(50);
  });
});

describe("undo and ending a run", () => {
  it("undoes and says the board was not saved", async () => {
    seed(keepAll, { checkpoint: 3 });
    failUpsert = true;
    expect(await undoAction({ ref, expected: 3 })).toMatchObject({
      ok: true,
      count: 2,
      saveFailed: true,
    });
  });

  it("reports a run that would not delete, and keeps the unsaved choice open", async () => {
    seed(keepAll, { checkpoint: 3 });
    failDelete = true;
    expect(await discardRunAction(ref)).toEqual({ ok: false, error: "Could not end the run. Try again." });
    expect(await discardRunAction(ref, true)).toEqual({
      ok: false,
      error: "Could not end the run. Try again.",
      canDiscard: true,
    });
  });
});

describe("the database's board limit", () => {
  it("is told in plain words when a new run's board is refused", async () => {
    insertError = { message: "board_limit: an account keeps at most 50 ranking boards" };
    tables.user_ranking_boards = [];
    const r = await startRunAction({ mode: "new", scope: "overall", formatSlug: "f" });
    expect(r).toEqual({
      ok: false,
      error: "You can keep 50 boards. Delete one on My Rankings to make room.",
    });
  });
});

describe("claiming a guest board", () => {
  beforeEach(() => {
    tables.ranking_guest_boards = [{ id: "g", guest_id: "guest", name: "Sunday", player_ids: start }];
  });

  it("keeps the guest board and cookie at the limit, and says when it goes", async () => {
    const one = tables.user_ranking_boards[0];
    tables.user_ranking_boards = Array.from({ length: 50 }, (_, i) => ({ ...one, id: `board-${i}` }));
    expect(await claimGuestBoardAction()).toEqual({
      ok: false,
      error:
        "You can keep 50 boards. Delete one on My Rankings, then come back here to keep your guest board. It is still deleted 48 hours after your last change.",
    });
    expect(tables.ranking_guest_boards).toHaveLength(1);
    expect(clearGuestCookie).not.toHaveBeenCalled();
  });

  it("keeps the cookie when the guest board cannot be read", async () => {
    failGuestRead = true;
    expect(await claimGuestBoardAction()).toMatchObject({ ok: false });
    expect(tables.ranking_guest_boards).toHaveLength(1);
    expect(clearGuestCookie).not.toHaveBeenCalled();
  });
});
