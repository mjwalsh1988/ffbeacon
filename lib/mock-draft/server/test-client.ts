/**
 * Test fixture: a stand-in for the admin client that holds rows in memory.
 *
 * Owns a small query builder that really applies filters, order, limits and the
 * 1,000 row cap, a list of every database function call, and rows for a room. Only
 * tests import it.
 */

import { defaultMockDraftSettings } from "../settings-rules";
import { RANDOM_CPU_PLAN, takeoverCpuMode } from "../cpu-modes";
import { DEFAULT_CPU_WEIGHTS } from "../cpu-weights";
import type { RoomCaller } from "./access";
import type { AdminClient } from "./results";

type Row = Record<string, unknown>;
type RpcHandler = (args: Row) => unknown;

export const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
export const MEMBER = "aaaaaaaa-0000-4000-8000-000000000002";
export const WATCHER = "aaaaaaaa-0000-4000-8000-000000000003";
export const ROOM_ID = "bbbbbbbb-0000-4000-8000-000000000001";
export const CODE = "abc123def4";

const ROW_CAP = 1000;

function readColumn(row: Row, path: string): unknown {
  // A joined table is a list of rows, and the tests join one row at most.
  const one = (value: unknown) => (Array.isArray(value) ? value[0] : value) as Row | null | undefined;
  return path.split(".").reduce<unknown>((value, key) => one(value)?.[key] ?? null, row);
}

function compare(a: unknown, b: unknown): number {
  return (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
}

export class FakeDatabase {
  tables: Record<string, Row[]> = {};
  calls: { name: string; args: Row }[] = [];
  handlers: Record<string, RpcHandler> = {};
  /** "table" or "table.action", to make that query fail. */
  broken = new Set<string>();
  /** The display name on each account. An id not listed has none. */
  names: Record<string, string> = { [OWNER]: "Olive", [MEMBER]: "Max" };

  /** The arguments of every call to one function. */
  callsTo(name: string): Row[] {
    return this.calls.filter((call) => call.name === name).map((call) => call.args);
  }

  get client(): AdminClient {
    return {
      from: (table: string) => this.query(table),
      auth: {
        admin: {
          getUserById: async (id: string) =>
            this.broken.has("auth")
              ? { data: { user: null }, error: { message: "auth is broken", status: 500 } }
              : { data: { user: { id, user_metadata: { display_name: this.names[id] } } }, error: null },
        },
      },
      rpc: async (name: string, args: Row) => {
        this.calls.push({ name, args });
        const handler = this.handlers[name];
        if (!handler) throw new Error(`no handler for ${name}`);
        const answer = await handler(args);
        return answer instanceof Error
          ? { data: null, error: { message: answer.message, code: (answer as { code?: string }).code } }
          : { data: answer, error: null };
      },
    } as unknown as AdminClient;
  }

  private query(table: string) {
    let action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let written: Row[] = [];
    let ignoreDuplicates = false;
    let keys: string[] = [];
    let single = false;
    let range: [number, number] = [0, ROW_CAP - 1];
    const filters: ((row: Row) => boolean)[] = [];
    const orders: { column: string; ascending: boolean }[] = [];

    const run = () => {
      if (this.broken.has(table) || this.broken.has(`${table}.${action}`)) {
        return { data: null, error: { message: `${table} is broken`, code: "XX000" } };
      }
      const rows = (this.tables[table] ??= []);
      let found = rows.filter((row) => filters.every((keep) => keep(row)));
      if (action === "insert") {
        found = written.map((row) => ({ id: ROOM_ID, pick_seq: 0, ...row }));
        rows.push(...found);
      } else if (action === "upsert") {
        for (const row of written) {
          const old = rows.find((other) => keys.every((key) => other[key] === row[key]));
          if (!old) rows.push(table === "mock_draft_member_views" ? viewRow(row) : { ...row });
          else if (!ignoreDuplicates) Object.assign(old, row);
        }
      } else if (action === "update") {
        for (const row of found) Object.assign(row, written[0]);
      } else if (action === "delete") {
        this.tables[table] = rows.filter((row) => !found.includes(row));
      }
      for (const { column, ascending } of [...orders].reverse()) {
        found = [...found].sort((a, b) => compare(readColumn(a, column), readColumn(b, column)) * (ascending ? 1 : -1));
      }
      found = found.slice(range[0], Math.min(range[1] + 1, range[0] + ROW_CAP));
      const data = structuredClone(found);
      return { data: single ? (data[0] ?? null) : data, error: null };
    };

    const write = (kind: typeof action, rows: Row | Row[]) => {
      action = kind;
      written = Array.isArray(rows) ? rows : [rows];
      return builder;
    };
    const filter = (keep: (row: Row) => boolean) => {
      filters.push(keep);
      return builder;
    };
    const builder = {
      select: () => builder,
      insert: (rows: Row | Row[]) => write("insert", rows),
      update: (row: Row) => write("update", row),
      delete: () => write("delete", []),
      upsert: (rows: Row | Row[], options: { onConflict: string; ignoreDuplicates?: boolean }) => {
        keys = options.onConflict.split(",");
        ignoreDuplicates = options.ignoreDuplicates ?? false;
        return write("upsert", rows);
      },
      eq: (column: string, value: unknown) => filter((row) => readColumn(row, column) === value),
      in: (column: string, values: unknown[]) => filter((row) => values.includes(readColumn(row, column))),
      neq: (column: string, value: unknown) => filter((row) => readColumn(row, column) !== value),
      is: (column: string, value: unknown) => filter((row) => readColumn(row, column) === value),
      not: (column: string, _operator: "is", value: unknown) => filter((row) => readColumn(row, column) !== value),
      order: (column: string, options: { ascending: boolean }) => {
        orders.push({ column, ascending: options.ascending });
        return builder;
      },
      limit: (count: number) => {
        range = [0, count - 1];
        return builder;
      },
      range: (from: number, to: number) => {
        range = [from, to];
        return builder;
      },
      single: () => {
        single = true;
        return builder;
      },
      maybeSingle: () => {
        single = true;
        return builder;
      },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve().then(run).then(resolve, reject),
    };
    return builder;
  }
}

export function roomRow(extra: Row = {}): Row {
  return {
    id: ROOM_ID,
    share_code: CODE,
    owner_id: OWNER,
    name: "Test room",
    draft_kind: "dynasty-startup",
    format_slug: "dynasty-ppr-sflex",
    teams: 10,
    rounds: 20,
    lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 },
    draft_order: "snake",
    seat_order: "manual",
    pick_timer_seconds: 60,
    cpu_autopick: true,
    cpu_pick_speed_seconds: 2,
    rookie_picks: false,
    rookie_rounds: 4,
    rookie_class_year: null,
    watch: "anyone",
    chat: true,
    status: "live",
    closed_at: null,
    current_pick_no: 1,
    pick_deadline_at: null,
    paused_remaining_ms: null,
    version: 5,
    pick_seq: 0,
    cpu_weights: structuredClone(DEFAULT_CPU_WEIGHTS),
    rookie_pick_values: null,
    started_at: "2026-12-31T00:00:00+00:00",
    completed_at: null,
    last_activity_at: "2026-12-31T00:00:00+00:00",
    ...extra,
  };
}

export function seatRow(seat: number, extra: Row = {}): Row {
  return {
    room_id: ROOM_ID,
    seat,
    member_id: null,
    is_computer: true,
    display_name: null,
    badge_style: null,
    badge_label: null,
    team_name: null,
    cpu_plan: RANDOM_CPU_PLAN,
    resolved_cpu_plan: takeoverCpuMode("dynasty-startup").slug,
    autopick: false,
    consecutive_timeouts: 0,
    last_seen_at: null,
    ...extra,
  };
}

export function personIn(seat: number, memberId: string, name: string, extra: Row = {}): Row {
  const person = { member_id: memberId, is_computer: false, display_name: name };
  return seatRow(seat, { ...person, cpu_plan: null, resolved_cpu_plan: null, ...extra });
}

export function viewRow(extra: Row = {}): Row {
  return {
    room_id: ROOM_ID,
    member_id: MEMBER,
    member_key: "cccccccc-0000-4000-8000-000000000001",
    order_id: "values",
    order_format_slug: null,
    order_board_id: null,
    imported_player_ids: null,
    imported_tier_breaks: null,
    imported_tier_labels: null,
    imported_label: null,
    imported_at: null,
    queue: [],
    announce_picks: "all",
    announce_clock: true,
    announce_chat: "when_closed",
    announce_shortcut: true,
    confirm_draft: true,
    tray_stop: null,
    last_seen_at: null,
    ...extra,
  };
}

/** One mock_draft_result. */
export function answer(status: string, extra: Row = {}): Row {
  return {
    status,
    version: 6,
    room_status: "live",
    current_pick_no: 1,
    deadline_at: null,
    paused_remaining_ms: null,
    pick_no: null,
    seq: null,
    picked_at: null,
    seat: null,
    member_key: null,
    ...extra,
  };
}

export function callerFor(userId: string): RoomCaller {
  const settings = defaultMockDraftSettings();
  settings.feature.enabled = true;
  return { userId, settings };
}

/** A room with the owner in team 1, a member in team 2 and computers in the rest. */
export function roomDatabase(room: Row = {}): FakeDatabase {
  const db = new FakeDatabase();
  const row = roomRow(room);
  db.tables = {
    mock_draft_rooms: [row],
    mock_draft_seats: Array.from({ length: row.teams as number }, (_, i) =>
      i === 0 ? personIn(1, OWNER, "Olive") : i === 1 ? personIn(2, MEMBER, "Max") : seatRow(i + 1),
    ),
    mock_draft_picks: [],
    mock_draft_member_views: [],
    mock_draft_removals: [],
    mock_draft_messages: [],
    mock_draft_room_pools: [],
    source_registry: [{ slug: "ffbeacon", display_name: "FF Beacon" }],
  };
  return db;
}
