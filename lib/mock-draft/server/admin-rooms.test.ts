import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminClient } from "./results";

vi.mock("server-only", () => ({}));

import { listRooms, ROOMS_PAGE_SIZE } from "./admin-rooms";

type Row = Record<string, unknown>;

/** Rows in memory, with the filters, order, range and head counts this list uses. */
function fakeClient(tables: Record<string, Row[]>, broken: string[] = []) {
  const query = (table: string) => {
    let rows = tables[table] ?? [];
    const orders: { column: string; ascending: boolean }[] = [];
    let range: [number, number] = [0, 999];
    let head = false;
    const run = () => {
      if (broken.includes(table)) return { data: null, count: null, error: { message: `${table} is broken` } };
      if (head) return { data: null, count: rows.length, error: null };
      const sorted = [...rows].sort((a, b) => {
        for (const { column, ascending } of orders) {
          const by = String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1);
          if (by !== 0) return by;
        }
        return 0;
      });
      return { data: sorted.slice(range[0], range[1] + 1), error: null };
    };
    const builder = {
      select: (_columns: string, options?: { head?: boolean }) => ((head = options?.head ?? false), builder),
      eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === value)), builder),
      order: (column: string, { ascending }: { ascending: boolean }) => (orders.push({ column, ascending }), builder),
      range: (from: number, to: number) => ((range = [from, to]), builder),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve().then(run).then(resolve, reject),
    };
    return builder;
  };
  return {
    from: query,
    auth: {
      admin: {
        getUserById: async (id: string) =>
          id === "broken"
            ? { data: { user: null }, error: { message: "down", status: 500 } }
            : { data: { user: { email: `${id}@example.com`, user_metadata: { display_name: `Name ${id}` } } }, error: null },
      },
    },
  } as unknown as AdminClient;
}

const row = (id: string, extra: Row = {}): Row => ({
  id,
  name: `Room ${id}`,
  share_code: `code-${id}`,
  owner_id: "u1",
  status: "lobby",
  closed_at: null,
  created_at: "2026-12-31T00:00:00+00:00",
  ...extra,
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listRooms", () => {
  it("words each status, and closed wins over the status a room had", async () => {
    const client = fakeClient({
      mock_draft_rooms: [
        row("5"),
        row("4", { status: "live" }),
        row("3", { status: "paused" }),
        row("2", { status: "complete" }),
        row("1", { status: "paused", closed_at: "2026-12-31T01:00:00+00:00" }),
      ],
      mock_draft_picks: [{ room_id: "4" }, { room_id: "4" }, { room_id: "2" }],
    });
    const { rooms, total } = await listRooms(client, 1);
    expect(total).toBe(5);
    expect(rooms.map((room) => room.status)).toEqual(["lobby", "drafting", "paused", "finished", "closed"]);
    expect(rooms.map((room) => room.pickCount)).toEqual([0, 2, 0, 1, 0]);
  });

  it("pages past 1,000 rooms with none skipped or repeated", async () => {
    const ids = Array.from({ length: 1030 }, (_, i) => String(i).padStart(4, "0"));
    // Every room has the same time, so only the id keeps the order.
    const client = fakeClient({ mock_draft_rooms: ids.map((id) => row(id)) });
    const first = await listRooms(client, 1);
    expect(first).toMatchObject({ total: 1030, page: 1, totalPages: Math.ceil(1030 / ROOMS_PAGE_SIZE) });
    const seen: string[] = [];
    for (let page = 1; page <= first.totalPages; page += 1) {
      seen.push(...(await listRooms(client, page)).rooms.map((room) => room.id));
    }
    expect(seen).toEqual([...ids].reverse());
    expect((await listRooms(client, 999)).page).toBe(first.totalPages);
    expect((await listRooms(client, Number.NaN)).page).toBe(1);
  });

  it("names owners without an email, and one unreadable account keeps the list", async () => {
    const client = fakeClient({
      mock_draft_rooms: [row("3"), row("2", { owner_id: null }), row("1", { owner_id: "broken" })],
    });
    const { rooms } = await listRooms(client, 1);
    expect(rooms.map((room) => room.ownerName)).toEqual(["Name u1", "Former member", "Name could not be read"]);
    expect(JSON.stringify(rooms)).not.toContain("@");
  });

  it.each(["mock_draft_rooms", "mock_draft_picks"])("throws when %s cannot be read", async (table) => {
    await expect(listRooms(fakeClient({ mock_draft_rooms: [row("1")] }, [table]), 1)).rejects.toThrow("broken");
  });
});
