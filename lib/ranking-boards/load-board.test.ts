import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  describeBoardMismatch,
  listBoardsForUser,
  loadBoardWithPlayers,
  type BoardAccess,
} from "./load-board";

const offerablePublishers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mock-draft/public-boards", () => ({ offerablePublishers }));

beforeEach(() => {
  offerablePublishers.mockReset().mockImplementation(async (ids: string[]) => new Set(ids));
});

const owner: BoardAccess = { kind: "owner", userId: "u1" };
const published: BoardAccess = { kind: "published" };

/** PostgREST returns at most this many rows per request, whatever is asked. */
const CAP = 1000;

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string } | null };

interface Call {
  table: string;
  columns: string;
  orders: string[];
  range: [number, number] | null;
}

function fakeClient(
  tables: Record<string, Row[]>,
  fail: { table?: string } = {},
) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, columns: "", orders: [], range: null };
      const filters: [string, unknown][] = [];
      const sorts: [string, boolean][] = [];
      calls.push(call);
      const run = (): Result => {
        if (fail.table === table)
          return { data: null, error: { message: "boom" } };
        const rows = (tables[table] ?? [])
          .filter((row) => filters.every(([k, v]) => row[k] === v))
          .sort((a, b) => {
            for (const [key, asc] of sorts) {
              const x = a[key] as string | number;
              const y = b[key] as string | number;
              if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
            }
            return 0;
          });
        const [from, to] = call.range ?? [0, rows.length];
        const page = rows.slice(from, Math.min(to + 1, from + CAP));
        if (!call.columns.includes("user_ranking_board_players(count)")) {
          return { data: page, error: null };
        }
        const all = tables.user_ranking_board_players ?? [];
        const counted = page.map((row) => ({
          ...row,
          user_ranking_board_players: [
            { count: all.filter((p) => p.board_id === row.id).length },
          ],
        }));
        return { data: counted, error: null };
      };
      const query = {
        select(columns: string) {
          call.columns = columns;
          return query;
        },
        eq(column: string, value: unknown) {
          filters.push([column, value]);
          return query;
        },
        order(column: string, options: { ascending: boolean }) {
          call.orders.push(column);
          sorts.push([column, options.ascending]);
          return query;
        },
        range(from: number, to: number) {
          call.range = [from, to];
          return query;
        },
        async maybeSingle() {
          const result = run();
          return {
            ...result,
            data: (result.data as Row[] | null)?.[0] ?? null,
          };
        },
        then(
          resolve: (value: Result) => unknown,
          reject?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve(run()).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return {
    client: client as unknown as Parameters<typeof loadBoardWithPlayers>[2],
    calls,
  };
}

const board = (id: string, over: Row = {}): Row => ({
  id,
  user_id: "u1",
  name: `Board ${id}`,
  scope: "overall",
  includes_defenders: false,
  updated_at: "2027-01-01T00:00:00Z",
  format_configs: { slug: "redraft-ppr", display_name: "Redraft 1QB PPR" },
  tiers_enabled: true,
  tier_breaks: [12, 24],
  tier_labels: { "1": "Best" },
  ...over,
});

const players = (boardId: string, count: number): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${boardId}-row-${String(i).padStart(5, "0")}`,
    board_id: boardId,
    player_id: `p${i}`,
    rank_position: i + 1,
    players: {
      slug: `player-${i}`,
      first_name: "First",
      last_name: `Last ${i}`,
      full_name: null,
      position: "RB",
      team: null,
      external_ids: { sleeper: String(i) },
    },
  }));

describe("loadBoardWithPlayers", () => {
  it("returns the board and every player past the 1,000 row cap, in order", async () => {
    const { client, calls } = fakeClient({
      user_ranking_boards: [board("b1"), board("b2")],
      user_ranking_board_players: [
        ...players("b1", 2300).reverse(),
        ...players("b2", 3),
      ],
    });
    const result = await loadBoardWithPlayers("b1", owner, client);
    if (result.status !== "ok") throw new Error("expected a board");
    expect(result.board).toEqual({
      id: "b1",
      name: "Board b1",
      scope: "overall",
      includesDefenders: false,
      format: { slug: "redraft-ppr", displayName: "Redraft 1QB PPR" },
      updatedAt: "2027-01-01T00:00:00Z",
      tiersEnabled: true,
      tierBreaks: [12, 24],
      tierLabels: { "1": "Best" },
    });
    expect(result.players).toHaveLength(2300);
    expect(result.players[0]).not.toHaveProperty("rowId");
    expect(result.players.map((p) => p.rankPosition)).toEqual(
      Array.from({ length: 2300 }, (_, i) => i + 1),
    );
    expect(result.players[0]).toMatchObject({
      playerId: "p0",
      name: "First Last 0",
      sleeperId: "0",
    });

    const pages = calls.filter((c) => c.table === "user_ranking_board_players");
    expect(pages.map((c) => c.range)).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    for (const page of pages)
      expect(page.orders).toEqual(["rank_position", "id"]);
  });

  const offered = (publisher = "u1") => ({
    user_ranking_boards: [board("b1", { name: "My private name" })],
    user_ranking_board_players: players("b1", 2),
    mock_draft_public_boards: [
      { board_id: "b1", publisher_id: publisher, label: "Staff board" },
    ],
  });

  it("returns a published board under its public label only", async () => {
    const { client } = fakeClient(offered());
    const result = await loadBoardWithPlayers("b1", published, client);
    expect(result).toMatchObject({
      status: "ok",
      board: { id: "b1", name: "Staff board" },
    });
    expect(JSON.stringify(result)).not.toContain("My private name");
    expect(JSON.stringify(result)).not.toContain('"u1"');
    expect(offerablePublishers).toHaveBeenCalledWith(["u1"]);
  });

  it.each<[string, string, BoardAccess, Parameters<typeof fakeClient>[0]]>([
    ["a board that is not there", "nope", owner, offered()],
    [
      "another member's board",
      "b1",
      { kind: "owner", userId: "u2" },
      offered(),
    ],
    [
      "an owner check with no user",
      "b1",
      { kind: "owner", userId: "" },
      offered(),
    ],
    [
      "an unpublished board",
      "b1",
      published,
      { ...offered(), mock_draft_public_boards: [] },
    ],
    ["a publisher who does not own the board", "b1", published, offered("u2")],
  ])(
    "refuses %s without reading players",
    async (_case, id, access, tables) => {
      const { client, calls } = fakeClient(tables);
      expect(await loadBoardWithPlayers(id, access, client)).toEqual({
        status: "not_found",
      });
      expect(calls.map((c) => c.table)).not.toContain(
        "user_ranking_board_players",
      );
    },
  );

  it("refuses a published board whose publisher is suspended or lost the permission", async () => {
    offerablePublishers.mockResolvedValue(new Set());
    const { client, calls } = fakeClient(offered());
    expect(await loadBoardWithPlayers("b1", published, client)).toEqual({
      status: "not_found",
    });
    expect(calls.map((c) => c.table)).toEqual(["mock_draft_public_boards"]);
  });

  it("throws, not not_found, when the publisher's permission cannot be read", async () => {
    offerablePublishers.mockRejectedValue(new Error("permissions down"));
    const { client } = fakeClient(offered());
    await expect(loadBoardWithPlayers("b1", published, client)).rejects.toThrow(
      "permissions down",
    );
  });

  it("throws when a player repeats because the board moved between pages", async () => {
    const rows = players("b1", 1200);
    rows[1100] = { ...rows[1100], player_id: "p5" };
    const { client } = fakeClient({
      user_ranking_boards: [board("b1")],
      user_ranking_board_players: rows,
    });
    await expect(loadBoardWithPlayers("b1", owner, client)).rejects.toThrow(
      "try again",
    );
  });

  it.each<[string, BoardAccess]>([
    ["user_ranking_boards", owner],
    ["user_ranking_board_players", owner],
    ["mock_draft_public_boards", published],
  ])("throws when the %s read fails", async (table, access) => {
    const { client } = fakeClient(offered(), { table });
    await expect(loadBoardWithPlayers("b1", access, client)).rejects.toThrow(
      "boom",
    );
  });
});

describe("listBoardsForUser", () => {
  const tables = {
    user_ranking_boards: [
      board("b1", { scope: "RB", format_configs: null }),
      board("b2", { updated_at: "2027-02-01T00:00:00Z" }),
      board("other", { user_id: "u2" }),
    ],
    user_ranking_board_players: [...players("b1", 1500), ...players("b2", 2)],
  };

  it("counts each of the user's boards without reading the players", async () => {
    const { client, calls } = fakeClient(tables);
    const list = await listBoardsForUser("u1", client);
    expect(
      list.map((b) => [b.id, b.playerCount, b.scope, b.format?.slug ?? null]),
    ).toEqual([
      ["b2", 2, "overall", "redraft-ppr"],
      ["b1", 1500, "RB", null],
    ]);
    expect(calls.map((c) => c.table)).toEqual(["user_ranking_boards"]);
    expect(list[0]).not.toHaveProperty("ownerId");
  });

  it("throws rather than showing no boards when the read fails", async () => {
    const { client } = fakeClient(tables, { table: "user_ranking_boards" });
    await expect(listBoardsForUser("u1", client)).rejects.toThrow("boom");
  });
});

describe("describeBoardMismatch", () => {
  const room = { slug: "dynasty-sf", displayName: "Dynasty Superflex" };
  const ppr = { slug: "redraft-ppr", displayName: "Redraft 1QB PPR" };

  it.each([
    [{ scope: "overall" as const, format: room }, null],
    [{ scope: "overall" as const, format: null }, null],
    [{ scope: "overall" as const, format: ppr }, "Built for Redraft 1QB PPR"],
    [{ scope: "RB" as const, format: room }, "Ranks only running backs"],
    [{ scope: "DEF" as const, format: null }, "Ranks only team defenses"],
    [
      { scope: "defense" as const, format: null },
      "Ranks only defensive players",
    ],
    [
      { scope: "RB" as const, format: ppr },
      "Built for Redraft 1QB PPR. Ranks only running backs",
    ],
  ])("describes %j", (input, expected) => {
    expect(describeBoardMismatch(input, room)).toBe(expected);
  });
});
