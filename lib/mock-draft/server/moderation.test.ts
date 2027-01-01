import { describe, expect, it, vi } from "vitest";
import type { AdminClient } from "./results";

vi.mock("server-only", () => ({}));

import {
  dismissReport,
  listReports,
  muteReportedSender,
  removeReportedMessage,
  REPORTS_PAGE_SIZE,
} from "./moderation";

type Row = Record<string, unknown>;

/** Rows in memory, with filters, order, range, counts and the 1,000 row cap. */
function fakeClient(tables: Record<string, Row[]>, { rpcStatus = "ok" } = {}) {
  const calls: { name: string; args: Row }[] = [];
  const query = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    const orders: { column: string; ascending: boolean }[] = [];
    let range: [number, number] = [0, 999];
    let patch: Row | null = null;
    let head = false;
    let single = false;
    const run = () => {
      let found = (tables[table] ?? []).filter((row) => filters.every((keep) => keep(row)));
      if (patch) for (const row of found) Object.assign(row, patch);
      if (head) return { data: null, count: found.length, error: null };
      for (const { column, ascending } of [...orders].reverse()) {
        found = [...found].sort(
          (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1),
        );
      }
      const data = structuredClone(found.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)));
      return { data: single ? (data[0] ?? null) : data, error: null };
    };
    const builder = {
      select: (_columns: string, options?: { head?: boolean }) => {
        head = options?.head ?? false;
        return builder;
      },
      update: (row: Row) => {
        patch = row;
        return builder;
      },
      eq: (column: string, value: unknown) => (filters.push((r) => r[column] === value), builder),
      is: (column: string, value: unknown) => (filters.push((r) => r[column] === value), builder),
      not: (column: string, _op: string, value: unknown) => (filters.push((r) => r[column] !== value), builder),
      in: (column: string, values: unknown[]) => (filters.push((r) => values.includes(r[column])), builder),
      order: (column: string, { ascending }: { ascending: boolean }) => (orders.push({ column, ascending }), builder),
      range: (from: number, to: number) => ((range = [from, to]), builder),
      maybeSingle: () => ((single = true), builder),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve().then(run).then(resolve, reject),
    };
    return builder;
  };
  const client = {
    from: query,
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { email: `${id}@example.com`, user_metadata: { display_name: `Name ${id}` } } },
          error: null,
        }),
      },
    },
    rpc: async (name: string, args: Row) => {
      calls.push({ name, args });
      return { data: { status: rpcStatus, version: 2, room_status: "live" }, error: null };
    },
  } as unknown as AdminClient;
  return { client, calls, tables };
}

function report(id: string, extra: Row = {}): Row {
  return {
    id,
    message_id: "m1",
    reporter_id: "u2",
    created_at: "2026-12-31T01:00:00+00:00",
    resolved_at: null,
    resolved_by: null,
    resolution: null,
    reason: null,
    ...extra,
  };
}

function seed(reports: Row[], message: Row = {}) {
  return fakeClient({
    mock_draft_message_reports: reports,
    mock_draft_messages: [
      {
        id: "m1",
        room_id: "r1",
        body: "<b>see https://example.com</b>",
        sender_id: "u1",
        sender_name: "Sam",
        badge_style: null,
        badge_label: null,
        removed_at: null,
        created_at: "2026-12-31T00:30:00+00:00",
        ...message,
      },
    ],
    mock_draft_rooms: [{ id: "r1", name: "Friday Mock", share_code: "abc123def4", closed_at: null }],
    user_preferences: [],
  });
}

describe("listReports", () => {
  it("returns waiting reports newest first with names and the text unchanged", async () => {
    const { client } = seed([
      report("a"),
      report("b", { created_at: "2026-12-31T02:00:00+00:00", reason: "rude", reporter_id: null }),
      report("c", { resolved_at: "2026-12-31T03:00:00+00:00", resolution: "no_action" }),
    ]);
    const page = await listReports(client, "waiting", 1);
    expect(page.reports.map((r) => r.id)).toEqual(["b", "a"]);
    expect(page.total).toBe(2);
    expect(page.reports[0]).toMatchObject({
      text: "<b>see https://example.com</b>",
      roomName: "Friday Mock",
      roomCode: "abc123def4",
      senderName: "Sam",
      sentAt: "2026-12-31T00:30:00+00:00",
      roomClosed: false,
      resolvedAt: null,
      reporterName: "Former member",
      reason: "rude",
      reportCount: 3,
      state: "open",
    });
    expect(page.reports[1]?.reporterName).toBe("Name u2");
    expect(JSON.stringify(page)).not.toContain("@example.com");
  });

  it("says when the room is closed", async () => {
    const db = seed([report("a")]);
    db.tables.mock_draft_rooms![0]!.closed_at = "2026-12-31T05:00:00+00:00";
    expect((await listReports(db.client, "waiting", 1)).reports[0]?.roomClosed).toBe(true);
  });

  it("shows the state of handled reports", async () => {
    const done = { resolved_at: "2026-12-31T03:00:00+00:00", resolution: "no_action" };
    const kept = await listReports(seed([report("a", done)]).client, "handled", 1);
    expect(kept.reports[0]?.state).toBe("dismissed");
    const gone = seed([report("a", done)], { removed_at: "2026-12-31T04:00:00+00:00" });
    expect((await listReports(gone.client, "handled", 1)).reports[0]?.state).toBe("removed");
  });

  it("pages, clamps a page past the end and counts past the row cap", async () => {
    const many = Array.from({ length: 1200 }, (_, i) => report(`r${String(i).padStart(4, "0")}`));
    const { client } = seed(many);
    const first = await listReports(client, "waiting", 1);
    expect(first.reports).toHaveLength(REPORTS_PAGE_SIZE);
    expect(first.reports[0]?.reportCount).toBe(1200);
    const past = await listReports(client, "waiting", 999);
    expect(past.page).toBe(past.totalPages);
    expect(past.reports.length).toBeGreaterThan(0);
  });

  it("answers an empty queue", async () => {
    expect(await listReports(seed([]).client, "waiting", 1)).toMatchObject({ reports: [], total: 0, page: 1 });
  });
});

describe("dismissReport", () => {
  it("closes every open report of that message and says how many", async () => {
    const db = seed([report("a"), report("b"), report("c", { message_id: "m2" })]);
    expect(await dismissReport(db.client, "a", "admin")).toEqual({ ok: true, count: 2 });
    const [first, second, other] = db.tables.mock_draft_message_reports!;
    expect(first).toMatchObject({ resolution: "no_action", resolved_by: "admin" });
    expect(second).toMatchObject({ resolution: "no_action" });
    expect(other?.resolved_at).toBeNull();
    expect(db.calls).toHaveLength(0);
  });

  it("refuses a report already handled", async () => {
    const db = seed([report("a", { resolved_at: "2026-12-31T03:00:00+00:00", resolution: "removed" })]);
    expect((await dismissReport(db.client, "a", "admin")).ok).toBe(false);
  });
});

describe("removeReportedMessage", () => {
  it("removes through the database function and closes every open report", async () => {
    const db = seed([report("a"), report("b")]);
    expect(await removeReportedMessage(db.client, "a", "admin")).toEqual({ ok: true });
    expect(db.calls).toEqual([
      { name: "mock_draft_remove_message", args: { p_room_id: "r1", p_message_id: "m1", p_actor_id: "admin" } },
    ]);
    for (const row of db.tables.mock_draft_message_reports!) expect(row.resolution).toBe("removed");
  });

  it("only closes reports when the message is already removed", async () => {
    const db = seed([report("a")], { removed_at: "2026-12-31T04:00:00+00:00" });
    expect(await removeReportedMessage(db.client, "a", "admin")).toEqual({ ok: true });
    expect(db.calls).toHaveLength(0);
  });

  it("leaves the reports open when the removal fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = seed([report("a")]);
    const broken = { ...db.client, rpc: async () => ({ data: null, error: { message: "no" } }) };
    const result = await removeReportedMessage(broken as unknown as AdminClient, "a", "admin");
    expect(result.ok).toBe(false);
    expect(db.tables.mock_draft_message_reports![0]?.resolved_at).toBeNull();
    vi.restoreAllMocks();
  });

  it("says when the report is gone", async () => {
    expect((await removeReportedMessage(seed([]).client, "zz", "admin")).ok).toBe(false);
  });
});

describe("muteReportedSender", () => {
  it("mutes the author in that room and closes the open reports as muted", async () => {
    const db = seed([report("a"), report("b")]);
    expect(await muteReportedSender(db.client, "a", "admin")).toEqual({ ok: true });
    expect(db.calls).toEqual([
      {
        name: "mock_draft_set_mute",
        args: { p_room_id: "r1", p_message_id: "m1", p_muted: true, p_actor_id: "admin" },
      },
    ]);
    for (const row of db.tables.mock_draft_message_reports!) expect(row.resolution).toBe("muted");
  });

  it("treats an already muted member as done", async () => {
    const db = seed([report("a")]);
    const same = fakeClient(db.tables, { rpcStatus: "unchanged" });
    expect(await muteReportedSender(same.client, "a", "admin")).toEqual({ ok: true });
  });

  it.each([
    [{ sender_id: null }, "This account was deleted."],
    [{ sender_id: "admin" }, "You cannot mute yourself."],
  ])("refuses without asking the database (%o)", async (message, error) => {
    const db = seed([report("a")], message);
    expect(await muteReportedSender(db.client, "a", "admin")).toEqual({ ok: false, error });
    expect(db.calls).toHaveLength(0);
    expect(db.tables.mock_draft_message_reports![0]?.resolved_at).toBeNull();
  });

  it.each([
    ["not_owner", "The room owner cannot be muted."],
    ["message_not_found", "That message is already gone."],
  ])("shows the refusal %s in words and leaves the reports open", async (rpcStatus, error) => {
    const db = seed([report("a")]);
    const refusing = fakeClient(db.tables, { rpcStatus });
    expect(await muteReportedSender(refusing.client, "a", "admin")).toEqual({ ok: false, error });
    expect(db.tables.mock_draft_message_reports![0]?.resolved_at).toBeNull();
  });
});
