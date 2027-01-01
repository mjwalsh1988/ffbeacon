import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ close: vi.fn(), store: vi.fn() }));
vi.mock("./room-controls", () => ({ closeUnattended: h.close }));
vi.mock("./finish-room", () => ({ storeResults: h.store }));

import { defaultMockDraftSettings } from "../settings-rules";
import { MAX_CLOSES_PER_RUN, runMockDraftCleanup } from "./cleanup";
import type { AdminClient } from "./results";

type Row = Record<string, unknown>;

/** Rows in memory with the filters the cleanup uses and the 1,000 row cap. */
interface Hooks {
  /** Runs after each read, with the table that was read. */
  onRead?: (table: string) => void;
  /** Takes the size of each id list a delete was given. */
  deleteSizes?: [string, number][];
}

function database(tables: Record<string, Row[]>, broken: string[] = [], hooks: Hooks = {}) {
  const client = {
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      const orders: string[] = [];
      let remove = false;
      let range = [0, 999];
      let listed = 0;
      const keep = (test: (row: Row) => boolean) => {
        filters.push(test);
        return builder;
      };
      const builder = {
        select: () => builder,
        delete: () => {
          remove = true;
          return builder;
        },
        eq: (c: string, v: unknown) => keep((row) => row[c] === v),
        is: (c: string, v: unknown) => keep((row) => row[c] === v),
        not: (c: string, _op: string, v: unknown) => keep((row) => row[c] !== v),
        lt: (c: string, v: string) => keep((row) => row[c] !== null && Date.parse(row[c] as string) < Date.parse(v)),
        gte: (c: string, v: string) => keep((row) => row[c] !== null && Date.parse(row[c] as string) >= Date.parse(v)),
        in: (c: string, v: unknown[]) => {
          listed = v.length;
          return keep((row) => v.includes(row[c]));
        },
        order: (c: string) => {
          orders.push(c);
          return builder;
        },
        range: (from: number, to: number) => {
          range = [from, to];
          return builder;
        },
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          const rows = tables[table] ?? [];
          const found = rows.filter((row) => filters.every((test) => test(row)));
          let answer: unknown;
          if (broken.includes(table)) answer = { data: null, count: null, error: { message: `${table} is broken` } };
          else if (remove) {
            hooks.deleteSizes?.push([table, listed]);
            tables[table] = rows.filter((row) => !found.includes(row));
            answer = { data: null, count: found.length, error: null };
          } else {
            const key = (row: Row) => orders.map((c) => String(row[c])).join("|");
            found.sort((a, b) => key(a).localeCompare(key(b)));
            answer = { data: found.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)), error: null };
          }
          if (!remove) hooks.onRead?.(table);
          return Promise.resolve(answer).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return client as unknown as AdminClient;
}

const NOW = Date.parse("2026-12-31T12:00:00Z");
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
const id = (n: number) => `room-${String(n).padStart(5, "0")}`;
const room = (n: number, extra: Row = {}): Row => ({
  id: id(n),
  status: "lobby",
  pick_seq: 0,
  closed_at: null,
  completed_at: null,
  last_activity_at: ago(1),
  ...extra,
});
const line = (n: number, roomNo: number, hours: number): Row => ({
  id: `line-${String(n).padStart(5, "0")}`,
  room_id: id(roomNo),
  created_at: ago(hours),
});
const tables = (given: Record<string, Row[]>): Record<string, Row[]> => ({
  mock_draft_rooms: [],
  mock_draft_messages: [],
  mock_draft_room_pools: [],
  mock_draft_picks: [],
  mock_draft_member_views: [],
  ...given,
});
const run = (
  t: Record<string, Row[]>,
  options = {},
  broken: string[] = [],
  settings = defaultMockDraftSettings(),
  hooks: Hooks = {},
) => runMockDraftCleanup(database(t, broken, hooks), settings, { now: NOW, ...options });
const view = (roomNo: number, hours: number, member = 1): Row => ({
  room_id: id(roomNo),
  member_id: `member-${member}`,
  last_seen_at: ago(hours),
});
const ids = (rows: Row[]) => rows.map((row) => row.id ?? row.room_id);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.close.mockReset().mockResolvedValue({ ok: true, data: {} });
  h.store.mockReset().mockResolvedValue({ results: {}, already: true });
});

describe("rooms with no pick", () => {
  it("removes lobby and closed rooms unused for 24 hours, and no other", async () => {
    const t = tables({
      mock_draft_rooms: [
        room(1, { last_activity_at: ago(25) }),
        room(2, { last_activity_at: ago(23) }),
        room(3, { last_activity_at: ago(25), status: "paused", closed_at: ago(25) }),
        room(4, { last_activity_at: ago(25), status: "live" }),
      ],
    });
    expect(await run(t)).toMatchObject({ roomsRemoved: 2, failedSteps: [] });
    expect(ids(t.mock_draft_rooms)).toEqual([id(2), id(4)]);
  });

  it("never removes a room that has a pick, and never touches a pick", async () => {
    const t = tables({
      mock_draft_rooms: [
        room(1, { last_activity_at: ago(9999), pick_seq: 1 }),
        room(2, { last_activity_at: ago(9999), pick_seq: 5, status: "paused", closed_at: ago(9000) }),
        room(3, { last_activity_at: ago(9999), pick_seq: 200, status: "complete", completed_at: ago(9999) }),
      ],
      mock_draft_picks: [{ room_id: id(1) }, { room_id: id(2) }, { room_id: id(3) }],
    });
    expect(await run(t)).toMatchObject({ roomsRemoved: 0 });
    expect(t.mock_draft_rooms).toHaveLength(3);
    expect(t.mock_draft_picks).toHaveLength(3);
  });

  it("keeps a room somebody was seen in, though nothing changed", async () => {
    const t = tables({
      mock_draft_rooms: [1, 2].map((n) => room(n, { last_activity_at: ago(25) })),
      mock_draft_member_views: [view(1, 1 / 60), view(2, 25)],
    });
    expect(await run(t)).toMatchObject({ roomsRemoved: 1, failedSteps: [] });
    expect(ids(t.mock_draft_rooms)).toEqual([id(1)]);
  });

  it("deletes no room when the visitors cannot be read", async () => {
    const t = tables({ mock_draft_rooms: [room(1, { last_activity_at: ago(25) })] });
    const summary = await run(t, {}, ["mock_draft_member_views"]);
    expect(summary.roomsRemoved).toBe(0);
    expect(summary.failedSteps).toEqual([expect.stringMatching(/^remove unused rooms: /)]);
    expect(t.mock_draft_rooms).toHaveLength(1);
  });

  it("keeps a room that starts between the read and the delete", async () => {
    const t = tables({ mock_draft_rooms: [room(1, { last_activity_at: ago(25) })] });
    let started = false;
    const onRead = (table: string) => {
      if (table !== "mock_draft_rooms" || started) return;
      started = true;
      Object.assign(t.mock_draft_rooms[0], { status: "live", last_activity_at: ago(0) });
    };
    expect(await run(t, {}, [], defaultMockDraftSettings(), { onRead })).toMatchObject({ roomsRemoved: 0 });
    expect(t.mock_draft_rooms).toHaveLength(1);
  });

  it("removes more than 1,000 rooms", async () => {
    const t = tables({
      mock_draft_rooms: Array.from({ length: 2350 }, (_, i) => room(i, { last_activity_at: ago(48) })),
    });
    expect(await run(t)).toMatchObject({ roomsRemoved: 2350 });
    expect(t.mock_draft_rooms).toEqual([]);
  });
});

describe("closing", () => {
  it("closes paused rooms idle for the settings time, passing the seconds", async () => {
    const t = tables({
      mock_draft_rooms: [
        room(1, { status: "paused", pick_seq: 3, last_activity_at: ago(73) }),
        room(2, { status: "paused", pick_seq: 3, last_activity_at: ago(71) }),
      ],
    });
    expect(await run(t)).toMatchObject({ pausedClosed: 1, roomsRemoved: 0 });
    expect(h.close.mock.calls).toEqual([[id(1), 72 * 3600]]);
  });

  it("uses a changed paused time", async () => {
    const settings = defaultMockDraftSettings();
    settings.retention.pausedRoomHours = 10;
    const t = tables({ mock_draft_rooms: [room(1, { status: "paused", pick_seq: 3, last_activity_at: ago(11) })] });
    await run(t, {}, [], settings);
    expect(h.close).toHaveBeenCalledWith(id(1), 36_000);
  });

  it("closes an idle lobby at the lobby time when it is the shorter one", async () => {
    const settings = defaultMockDraftSettings();
    settings.limits.lobbyIdleHours = 2;
    const t = tables({ mock_draft_rooms: [room(1, { last_activity_at: ago(3) })] });
    expect(await run(t, {}, [], settings)).toMatchObject({ lobbiesClosed: 1, roomsRemoved: 0 });
    expect(h.close).toHaveBeenCalledWith(id(1), 7200);
  });

  it("counts a room used since, carries on past a failure and reports it", async () => {
    h.close
      .mockResolvedValueOnce({ ok: false, code: "not_due" })
      .mockResolvedValueOnce({ ok: false, code: "failed" });
    const t = tables({
      mock_draft_rooms: [1, 2, 3].map((n) => room(n, { status: "paused", pick_seq: 1, last_activity_at: ago(100) })),
      mock_draft_room_pools: [],
    });
    const summary = await run(t);
    expect(summary).toMatchObject({ pausedClosed: 1, stillInUse: 1 });
    expect(summary.failedSteps).toEqual(["close paused rooms: 1 paused rooms could not be closed"]);
  });

  it("closes the rooms left longest first, and a room still in use costs no close", async () => {
    h.close.mockResolvedValueOnce({ ok: false, code: "not_due" });
    const t = tables({
      mock_draft_rooms: [1, 2, 3].map((n) =>
        room(n, { status: "paused", pick_seq: 1, last_activity_at: ago(100 + n) }),
      ),
    });
    expect(await run(t, { maxCloses: 1 })).toMatchObject({ stillInUse: 1, pausedClosed: 1, closesDeferred: 1 });
    expect(h.close.mock.calls.map((c) => c[0])).toEqual([id(3), id(2)]);
  });

  it("bounds the closes in one run", async () => {
    const t = tables({
      mock_draft_rooms: Array.from({ length: 1100 }, (_, i) =>
        room(i, { status: "paused", pick_seq: 1, last_activity_at: ago(100) }),
      ),
    });
    expect(await run(t)).toMatchObject({
      pausedClosed: MAX_CLOSES_PER_RUN,
      closesDeferred: 1100 - MAX_CLOSES_PER_RUN,
    });
  });
});

describe("chat and pools", () => {
  const DAY = 24;
  const rooms = () => [
    room(1, { status: "complete", pick_seq: 9, completed_at: ago(31 * DAY) }),
    room(2, { status: "complete", pick_seq: 9, completed_at: ago(29 * DAY) }),
    room(3, { status: "paused", pick_seq: 9, closed_at: ago(31 * DAY) }),
    room(4, { status: "live", pick_seq: 9 }),
  ];

  it("deletes chat 30 days after the room finished or closed", async () => {
    const t = tables({
      mock_draft_rooms: rooms(),
      mock_draft_messages: [1, 2, 3, 4].map((n) => line(n, n, 40 * DAY)),
    });
    expect(await run(t)).toMatchObject({ chatLinesDeleted: 2 });
    expect(t.mock_draft_messages.map((m) => m.room_id)).toEqual([id(2), id(4)]);
  });

  it("finds old lines past the first 1,000", async () => {
    // Lines are read by room id, so the finished room (5) is past the first page.
    const t = tables({
      mock_draft_rooms: [...rooms(), room(5, { status: "complete", pick_seq: 9, completed_at: ago(31 * DAY) })],
      mock_draft_messages: [
        ...Array.from({ length: 1500 }, (_, i) => line(i, 4, 40 * DAY)),
        ...Array.from({ length: 1200 }, (_, i) => line(2000 + i, 5, 40 * DAY)),
      ],
    });
    expect(await run(t)).toMatchObject({ chatLinesDeleted: 1200 });
    expect(t.mock_draft_messages).toHaveLength(1500);
  });

  it("deletes the pools of finished and closed rooms only", async () => {
    const t = tables({ mock_draft_rooms: rooms(), mock_draft_room_pools: [1, 2, 3, 4].map((n) => ({ room_id: id(n) })) });
    expect(await run(t)).toMatchObject({ poolsDeleted: 3 });
    expect(ids(t.mock_draft_room_pools)).toEqual([id(4)]);
  });

  it("keeps the pool of a finished room whose results cannot be stored, and reports it", async () => {
    h.store.mockResolvedValueOnce({ results: null, already: false });
    const t = tables({ mock_draft_rooms: rooms(), mock_draft_room_pools: [1, 2, 3, 4].map((n) => ({ room_id: id(n) })) });
    const summary = await run(t);
    expect(summary.poolsDeleted).toBe(2);
    expect(ids(t.mock_draft_room_pools)).toEqual([id(1), id(4)]);
    expect(h.store.mock.calls.map((call) => call[1])).toEqual([id(1), id(2)]);
    expect(summary.failedSteps).toEqual([expect.stringMatching(/^delete finished pools: 1 finished drafts/)]);
  });

  it("deletes a line sent after the finish with the rest of its room", async () => {
    const t = tables({
      mock_draft_rooms: [room(5, { status: "complete", pick_seq: 9, completed_at: ago(30 * DAY + 0.25) })],
      mock_draft_messages: [line(1, 5, 31 * DAY), line(2, 5, 30 * DAY - 0.25)],
    });
    expect(await run(t)).toMatchObject({ chatLinesDeleted: 2 });
    expect(t.mock_draft_messages).toEqual([]);
  });

  it("deletes no room, chat or pool when the rooms cannot be read", async () => {
    const t = tables({
      mock_draft_rooms: [...rooms(), room(5, { last_activity_at: ago(48) })],
      mock_draft_messages: [line(1, 1, 40 * DAY)],
      mock_draft_room_pools: [{ room_id: id(1) }],
    });
    await run(t, {}, ["mock_draft_rooms"]);
    expect([t.mock_draft_rooms.length, t.mock_draft_messages.length, t.mock_draft_room_pools.length]).toEqual([5, 1, 1]);
  });

  it("keeps a line or a pool whose room was not in the rooms read", async () => {
    const t = tables({ mock_draft_messages: [line(1, 9, 40 * DAY)], mock_draft_room_pools: [{ room_id: id(9) }] });
    expect(await run(t)).toMatchObject({ chatLinesDeleted: 0, poolsDeleted: 0, failedSteps: [] });
    expect([t.mock_draft_messages.length, t.mock_draft_room_pools.length]).toEqual([1, 1]);
  });

  it("deletes the chat of 20 rooms at a time", async () => {
    const all = Array.from({ length: 45 }, (_, n) => n);
    const t = tables({
      mock_draft_rooms: all.map((n) => room(n, { status: "complete", pick_seq: 9, completed_at: ago(31 * DAY) })),
      mock_draft_messages: all.map((n) => line(n, n, 40 * DAY)),
    });
    const deleteSizes: [string, number][] = [];
    await run(t, {}, [], defaultMockDraftSettings(), { deleteSizes });
    expect(deleteSizes).toEqual([20, 20, 5].map((size) => ["mock_draft_messages", size]));
  });

  it("starts no delete after the time bound and counts what is left", async () => {
    const t = tables({
      mock_draft_rooms: [...rooms(), room(5, { last_activity_at: ago(48) })],
      mock_draft_messages: [line(1, 1, 40 * DAY)],
      mock_draft_room_pools: [{ room_id: id(1) }],
    });
    expect(await run(t, { budgetMs: 0 })).toMatchObject({
      roomsRemoved: 0,
      chatLinesDeleted: 0,
      poolsDeleted: 0,
      // One unused room and one room's chat. The finished pool is counted on its own.
      deletesDeferred: 2,
      poolsDeferred: 1,
      // Room 1 finished 31 days ago.
      failedSteps: [expect.stringMatching(/^delete finished pools: .*48 hours/)],
    });
    expect([t.mock_draft_rooms.length, t.mock_draft_messages.length, t.mock_draft_room_pools.length]).toEqual([5, 1, 1]);
  });

  it("does not report a pool deferred for a draft finished lately", async () => {
    const t = tables({
      mock_draft_rooms: [room(1, { status: "complete", pick_seq: 9, completed_at: ago(47), results: null })],
      mock_draft_room_pools: [{ room_id: id(1) }],
    });
    expect(await run(t, { budgetMs: 0 })).toMatchObject({ poolsDeferred: 1, failedSteps: [] });
  });

  it("counts and reports finished drafts with no results and no pool", async () => {
    const done = { status: "complete", pick_seq: 9, completed_at: ago(1) };
    const t = tables({
      // More than one page of ids, each with stored results, and three without.
      mock_draft_rooms: [
        ...Array.from({ length: 1200 }, (_, n) => room(n, { ...done, results: {} })),
        ...[2000, 2001, 2002].map((n) => room(n, { ...done, results: null })),
      ],
      mock_draft_room_pools: [{ room_id: id(2000) }],
    });
    h.store.mockResolvedValue({ results: null, already: false });
    const summary = await run(t);
    expect(summary.resultsLost).toBe(2);
    expect(summary.failedSteps).toContainEqual(
      "check finished drafts: 2 finished drafts have no stored results and no player pool",
    );
  });

  it("keeps counting a draft whose results were lost days ago, and no longer fails for it", async () => {
    const lost = (n: number, hours: number) =>
      room(n, { status: "complete", pick_seq: 9, completed_at: ago(hours), results: null });
    const old = tables({ mock_draft_rooms: [lost(1, 49), lost(2, 24 * 90)] });
    expect(await run(old)).toMatchObject({ resultsLost: 2, failedSteps: [] });
    // A new one still fails, and is not hidden among the old.
    const mixed = tables({ mock_draft_rooms: [lost(1, 49), lost(2, 47)] });
    expect(await run(mixed)).toMatchObject({
      resultsLost: 2,
      failedSteps: ["check finished drafts: 1 finished drafts have no stored results and no player pool"],
    });
  });

  it("runs the other rules when one cannot read", async () => {
    const t = tables({ mock_draft_rooms: rooms(), mock_draft_room_pools: [{ room_id: id(1) }] });
    const summary = await run(t, {}, ["mock_draft_messages"]);
    expect(summary.poolsDeleted).toBe(1);
    expect(summary.failedSteps).toEqual([expect.stringMatching(/^delete old chat: /)]);
  });
});
