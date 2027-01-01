import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const stripe = vi.hoisted(() => ({
  session: vi.fn(async (_id: string): Promise<unknown> => ({ ok: false })),
}));
vi.mock("@/lib/stripe/client", () => ({
  retrieveCheckoutSession: stripe.session,
  stripeMode: (live: boolean | null) => (live === false ? "other" : "same"),
}));
const mockDraft = vi.hoisted(() => ({
  leaveAllRooms: vi.fn(async (_admin: unknown, _userId: string): Promise<void> => {}),
}));
vi.mock("@/lib/mock-draft/server/leave-rooms", () => mockDraft);

import {
  DELETION_ERRORS,
  deleteAccount,
  listUnfinishedDeletions,
  loadDeletionTarget,
} from "./delete-account";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const EMAIL = "Sam_One@example.com";

type Row = Record<string, unknown>;

/** Rows per table, two storage buckets and the auth users. A read answers 1,000 rows at most. */
function fake(seed: Record<string, Row[]>, files: Record<string, string[]> = {}) {
  const tables: Record<string, Row[]> = structuredClone(seed);
  const users: Record<string, Row> = {
    [USER]: { id: USER, email: EMAIL, email_confirmed_at: "2026-01-01", created_at: "2026-01-01" },
    [ADMIN]: { id: ADMIN, email: "admin@example.com", email_confirmed_at: "x", created_at: "x" },
  };
  const fail = new Set<string>();
  const log: string[] = [];
  let onDeleted = () => {};
  let onCleared = () => {};
  const get = (row: Row, column: string) => {
    const [head, key] = column.split("->>");
    return key ? (row[head] as Row | null)?.[key] : row[head];
  };

  const from = (table: string) => {
    const tests: Array<(row: Row) => boolean> = [];
    let op: "select" | "delete" | "update" | "upsert" = "select";
    let patch: Row = {};
    let window: [number, number] = [0, 999];
    let newestFirst: string | null = null;
    const run = () => {
      if (fail.has(`${op} ${table}`)) return { data: null, error: { message: "down" } };
      const rows = tables[table] ?? [];
      const hit = rows.filter((row) => tests.every((t) => t(row)));
      if (op !== "select") log.push(`${op} ${table}`);
      if (op === "delete") tables[table] = rows.filter((row) => !hit.includes(row));
      if (op === "update") hit.forEach((row) => Object.assign(row, patch));
      if (op === "upsert") {
        const same = rows.find((row) => row.account_id === patch.account_id);
        if (same) Object.assign(same, patch);
        else tables[table] = [...rows, { ...patch }];
        onCleared();
      }
      const column = newestFirst;
      if (column) hit.sort((a, b) => String(b[column]).localeCompare(String(a[column])));
      return { data: hit.slice(window[0], Math.min(window[1] + 1, window[0] + 1000)), error: null };
    };
    const query = {
      select: () => query,
      delete: () => ((op = "delete"), query),
      update: (value: Row) => ((op = "update"), (patch = value), query),
      upsert: (value: Row) => ((op = "upsert"), (patch = value), query),
      neq: (c: string, v: unknown) => (tests.push((r) => get(r, c) !== v), query),
      not: (c: string, _op: string, v: unknown) => (tests.push((r) => (get(r, c) ?? null) !== v), query),
      eq: (c: string, v: unknown) => (tests.push((r) => get(r, c) === v), query),
      is: (c: string, v: unknown) => (tests.push((r) => (get(r, c) ?? null) === v), query),
      in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(get(r, c))), query),
      ilike: (c: string, pattern: string) => {
        // As the API reads it: * and % match anything, a backslash escapes.
        const source = pattern.replace(/\\([\\%_])|([*%])|([.+?^${}()|[\]])/g, (_, esc, any, special) =>
          esc ? (esc === "\\" ? "\\\\" : esc) : any ? ".*" : `\\${special}`,
        );
        const re = new RegExp(`^${source}$`, "i");
        tests.push((r) => re.test(String(get(r, c) ?? "")));
        return query;
      },
      order: (c: string, o?: { ascending: boolean }) => {
        if (o?.ascending === false) newestFirst = c;
        return query;
      },
      range: (a: number, b: number) => ((window = [a, b]), query),
      limit: (n: number) => ((window = [0, n - 1]), query),
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (done: (value: unknown) => unknown) => Promise.resolve(run()).then(done),
    };
    return query;
  };

  const storage = {
    from: (bucket: string) => ({
      list: async (folder: string, { limit, offset }: { limit: number; offset: number }) => {
        if (fail.has(`list ${bucket}`)) return { data: null, error: { message: "down" } };
        const names = new Map<string, boolean>();
        for (const path of files[bucket] ?? []) {
          if (!path.startsWith(`${folder}/`)) continue;
          const [name, ...rest] = path.slice(folder.length + 1).split("/");
          names.set(name, rest.length === 0);
        }
        const data = [...names].map(([name, isFile]) => ({ name, id: isFile ? name : null }));
        return { data: data.slice(offset, offset + limit), error: null };
      },
      remove: async (paths: string[]) => {
        log.push(`remove ${bucket}`);
        if (!fail.has(`keep ${bucket}`)) {
          files[bucket] = (files[bucket] ?? []).filter((path) => !paths.includes(path));
        }
        return { data: [], error: null };
      },
    }),
  };

  const auth = {
    admin: {
      getUserById: async (id: string) => {
        if (fail.has("auth read")) return { data: { user: null }, error: { status: 500, message: "down" } };
        return users[id]
          ? { data: { user: users[id] }, error: null }
          : { data: { user: null }, error: { status: 404, message: "User not found" } };
      },
      deleteUser: async (id: string) => {
        if (fail.has("auth delete")) return { data: { user: null }, error: { message: "Database error" } };
        log.push("delete account");
        delete users[id];
        // What the foreign keys do.
        for (const row of tables.signal_check_analyses ?? []) if (row.user_id === id) row.user_id = null;
        for (const row of tables.orders ?? []) if (row.user_id === id) row.user_id = null;
        onDeleted();
        return { data: { user: {} }, error: null };
      },
    },
  };
  return {
    admin: { from, storage, auth } as unknown as Parameters<typeof deleteAccount>[0],
    tables,
    users,
    files,
    fail,
    log,
    /** Runs right after the record is written, before anything is cleared. */
    afterRecord: (fn: () => void) => {
      onCleared = fn;
    },
    /** Runs right after the account is gone. */
    afterDelete: (fn: () => void) => {
      onDeleted = fn;
    },
  };
}

const full = () =>
  fake(
    {
      user_preferences: [{ user_id: USER, is_admin: false }, { user_id: ADMIN, is_admin: true }],
      orders: [
        { id: "o1", user_id: USER, payment_status: "paid", fulfillment_status: "delivered" },
        { id: "o2", user_id: OTHER, payment_status: "paid", fulfillment_status: "queued" },
      ],
      order_deliverables: [{ order_id: "o1" }, { order_id: "o2" }],
      order_admin_snapshots: [{ order_id: "o1" }, { order_id: "o2" }],
      guide_question_submissions: [
        { id: "m1", submitted_user_id: USER, email: "elsewhere@example.com" },
        { id: "m2", submitted_user_id: null, email: "sam_one@EXAMPLE.com" },
        { id: "m3", submitted_user_id: null, email: "samXone@example.com" },
        { id: "m4", submitted_user_id: OTHER, email: "other@example.com" },
      ],
      signal_check_analyses: [
        { id: "a1", user_id: USER, is_public: false },
        { id: "a2", user_id: USER, is_public: true },
        { id: "a3", user_id: OTHER, is_public: false },
      ],
      league_sync_attempts: [{ actor_key: `user:${USER}` }, { actor_key: `user:${OTHER}` }],
      rate_limit_hits: [{ key: `user:${USER}` }, { key: "ip:abc" }],
      signal_scout_activity_counters: [{ identity_key: `user:${USER}` }, { identity_key: "guest:1" }],
      league_refresh_attempts: [
        { league_id: "l1", triggered_by_user_id: USER },
        { league_id: "l2", triggered_by_user_id: OTHER },
      ],
      membership_subscriptions: [],
      donation_receipts: [],
      account_deletions: [],
      membership_events: [{ id: "e1", kind: "renewal_unrecognized", data: { userId: USER, paidCents: 5 } }],
    },
    {
      "user-avatars": [`${USER}/avatar-1.png`, `${USER}/old/avatar-0.png`, `${OTHER}/avatar-1.png`],
      "order-files": ["orders/o1/d1/review.pdf", "orders/o2/d2/review.pdf"],
    },
  );

const go = (db: ReturnType<typeof fake>, over: Partial<Parameters<typeof deleteAccount>[1]> = {}) =>
  deleteAccount(db.admin, { userId: USER, confirmation: EMAIL, adminId: ADMIN, ...over });

/** Nothing written, nothing removed. */
const untouched = (db: ReturnType<typeof fake>) => {
  expect(db.log).toEqual([]);
  expect(db.users[USER]).toBeDefined();
  expect(db.tables.account_deletions).toEqual([]);
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("setTimeout", (fn: () => void) => fn());
  stripe.session.mockReset().mockResolvedValue({ ok: false });
  mockDraft.leaveAllRooms.mockReset().mockResolvedValue();
});
afterEach(() => vi.unstubAllGlobals());

const done = { ok: true, failedStep: null };

describe("deleteAccount", () => {
  it("clears this account's data, keeps everybody else's, and deletes the account", async () => {
    const db = full();
    expect(await go(db)).toEqual(done);

    expect(db.users[USER]).toBeUndefined();
    expect(db.files["user-avatars"]).toEqual([`${OTHER}/avatar-1.png`]);
    expect(db.files["order-files"]).toEqual(["orders/o2/d2/review.pdf"]);
    expect(db.tables.order_deliverables).toEqual([{ order_id: "o2" }]);
    expect(db.tables.order_admin_snapshots).toEqual([{ order_id: "o2" }]);
    expect(db.tables.guide_question_submissions.map((r) => r.id)).toEqual(["m3", "m4"]);
    expect(db.tables.signal_check_analyses.map((r) => r.id)).toEqual(["a2", "a3"]);
    expect(db.tables.league_sync_attempts).toEqual([{ actor_key: `user:${OTHER}` }]);
    expect(db.tables.rate_limit_hits).toEqual([{ key: "ip:abc" }]);
    expect(db.tables.signal_scout_activity_counters).toEqual([{ identity_key: "guest:1" }]);
    expect(db.tables.league_refresh_attempts.map((r) => r.triggered_by_user_id)).toEqual([null, OTHER]);
    expect(db.tables.membership_events[0].data).toEqual({ paidCents: 5 });
  });

  it("never writes to an order", async () => {
    const db = full();
    await go(db);
    expect(db.tables.orders).toHaveLength(2);
    expect(db.log).not.toContain("update orders");
    expect(db.log).not.toContain("delete orders");
  });

  it("removes the photo before the account", async () => {
    const db = full();
    await go(db);
    expect(db.log.indexOf("remove user-avatars")).toBeLessThan(db.log.indexOf("delete account"));
  });

  it("leaves mock draft rooms once, before the account goes", async () => {
    const db = full();
    mockDraft.leaveAllRooms.mockImplementation(async () => {
      expect(db.users[USER]).toBeDefined();
      db.log.push("leave rooms");
    });
    expect(await go(db)).toEqual(done);
    expect(mockDraft.leaveAllRooms.mock.calls).toEqual([[db.admin, USER]]);
    expect(db.log.indexOf("leave rooms")).toBeLessThan(db.log.indexOf("delete account"));
  });

  it("keeps the account when the mock draft rooms cannot be left, and finishes on a second run", async () => {
    const db = full();
    mockDraft.leaveAllRooms.mockRejectedValueOnce(new Error("down"));
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.partial });
    expect(db.users[USER]).toBeDefined();
    expect(db.tables.account_deletions[0].failed_step).toBe("mock draft rooms");
    expect(await go(db)).toEqual(done);
  });

  it("leaves messages alone when the address was never confirmed", async () => {
    const db = full();
    db.users[USER].email_confirmed_at = null;
    await go(db);
    expect(db.tables.guide_question_submissions.map((r) => r.id)).toEqual(["m2", "m3", "m4"]);
  });

  it("finds messages past the first 1,000 rows", async () => {
    const db = full();
    db.tables.guide_question_submissions = Array.from({ length: 2300 }, (_, i) => ({
      id: `m${i}`,
      submitted_user_id: null,
      email: EMAIL,
    }));
    await go(db);
    expect(db.tables.guide_question_submissions).toEqual([]);
  });

  it.each([OTHER, "sam@example.com", ""])("changes nothing when %j is typed", async (confirmation) => {
    const db = full();
    expect(await go(db, { confirmation })).toEqual({ ok: false, error: DELETION_ERRORS.confirm });
    untouched(db);
  });

  it("takes the account id as confirmation only when there is no address", async () => {
    const db = full();
    expect(await go(db, { confirmation: USER })).toEqual({ ok: false, error: DELETION_ERRORS.confirm });
    db.users[USER].email = "";
    expect(await go(db, { confirmation: USER })).toEqual(done);
  });

  it("refuses the admin's own account and any other admin", async () => {
    const db = full();
    expect(await go(db, { userId: ADMIN, confirmation: "admin@example.com" })).toEqual({
      ok: false,
      error: DELETION_ERRORS.admin,
    });
    expect(
      await go(db, { userId: ADMIN, confirmation: "admin@example.com", adminId: OTHER }),
    ).toEqual({ ok: false, error: DELETION_ERRORS.admin });
    untouched(db);
  });

  it.each(["pending", "active", "past_due"])("refuses while a renewal is %s", async (status) => {
    const db = full();
    db.tables.membership_subscriptions = [{ id: "s1", user_id: USER, status }];
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.renewal });
    untouched(db);
  });

  it.each([
    ["by renewal", { subscription_id: "s1", order_id: null }],
    ["by order only", { subscription_id: null, order_id: "o1" }],
  ])("refuses while a failed cancel is waiting, named %s", async (_, ids) => {
    const db = full();
    const failed = { kind: "subscription_cancel_failed", created_at: "2026-12-02T00:00:00Z", ...ids };
    const canceled = { kind: "subscription_canceled", subscription_id: "s1", created_at: "2026-12-01T00:00:00Z" };
    db.tables.membership_subscriptions = [
      { id: "s1", user_id: USER, status: "canceled", origin_order_id: "o1" },
    ];
    db.tables.membership_events = [failed, canceled];
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.cancelPending });
    untouched(db);

    canceled.created_at = "2026-12-03T00:00:00Z";
    db.tables.membership_events = [failed, canceled];
    expect(await go(db)).toEqual(done);
  });

  it.each(["auth read", "select user_preferences", "select orders", "select membership_subscriptions"])(
    "changes nothing when a read fails: %s",
    async (step) => {
      const db = full();
      db.fail.add(step);
      expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.unread });
      untouched(db);
    },
  );

  it.each([
    "list user-avatars",
    "keep user-avatars",
    "delete guide_question_submissions",
    "update league_refresh_attempts",
    "auth delete",
  ])("keeps the account when a step fails, and finishes on a second run: %s", async (step) => {
    const db = full();
    db.fail.add(step);
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.partial });
    expect(db.users[USER]).toBeDefined();
    db.fail.clear();
    expect(await go(db)).toEqual(done);
  });

  it("says there is no such account", async () => {
    expect(await go(full(), { userId: OTHER })).toEqual({ ok: false, error: DELETION_ERRORS.missing });
  });
});

describe("a failed cancel that names only its order", () => {
  const at = (day: number) => `2026-12-0${day}T00:00:00Z`;
  const failed = (order_id: string, day: number) => ({
    kind: "subscription_cancel_failed",
    subscription_id: null,
    order_id,
    created_at: at(day),
  });
  const canceled = (subscription_id: string, day: number) => ({
    kind: "subscription_canceled",
    subscription_id,
    created_at: at(day),
  });
  const two = () => {
    const db = full();
    db.tables.membership_subscriptions = [
      { id: "s1", user_id: USER, status: "canceled", origin_order_id: "o1" },
      { id: "s2", user_id: USER, status: "canceled", origin_order_id: "o9" },
    ];
    return db;
  };

  it("is held against its own renewal's cancel, not a later one of another renewal", async () => {
    const db = two();
    db.tables.membership_events = [failed("o1", 2), canceled("s1", 1), canceled("s2", 3)];
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.cancelPending });
    untouched(db);
    db.tables.membership_events = [failed("o1", 2), canceled("s1", 2), canceled("s2", 1)];
    expect(await go(db)).toEqual(done);
  });

  it("is found through the order's own link when no renewal started from it", async () => {
    const db = two();
    db.tables.orders.push({ id: "o5", user_id: USER, subscription_id: "s2" });
    db.tables.membership_events = [failed("o5", 2), canceled("s1", 3)];
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.cancelPending });
    // The renewal an order started comes before the one it is linked to.
    db.tables.orders.find((o) => o.id === "o1")!.subscription_id = "s2";
    db.tables.membership_events = [failed("o1", 2), canceled("s1", 3)];
    expect(await go(db)).toEqual(done);
  });

  it("does not block when its order belongs to no renewal", async () => {
    const db = two();
    db.tables.orders.push({ id: "o6", user_id: USER, subscription_id: null });
    db.tables.membership_events = [failed("o6", 2)];
    expect(await go(db)).toEqual(done);
  });
});

describe("what an order or a donation stops", () => {
  it("refuses while a card dispute on an order is open, and not once it is closed", async () => {
    const db = full();
    db.tables.orders[0].dispute_status = "open";
    expect(await loadDeletionTarget(db.admin, USER)).toMatchObject({ blockedOrderId: "o1" });
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.dispute });
    untouched(db);
    db.tables.orders[0].dispute_status = "lost";
    expect(await go(db)).toEqual(done);
  });

  it("refuses while a card page is still open on an unpaid order", async () => {
    const db = full();
    const order = { id: "o7", user_id: USER, payment_method: "stripe", payment_status: "unpaid" };
    db.tables.orders.push({ ...order, stripe_session_id: "cs_1" });
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.openCheckout });
    untouched(db);
    db.tables.orders.at(-1)!.payment_status = "expired";
    expect(await go(db)).toEqual(done);
  });

  const disputed = {
    id: "d1",
    stripe_session_id: "cs_d",
    livemode: true,
    dispute_status: "needs_response",
    amount_total_cents: 2500,
    created_at: "2026-12-03T00:00:00Z",
    disputed_at: "2026-12-10T00:00:00Z",
  };
  const confirmed = { checkedDonations: ["d1"] };

  it("refuses while a donation from the same address is under dispute", async () => {
    const db = full();
    db.tables.donation_receipts = [disputed];
    stripe.session.mockResolvedValue({ ok: true, data: { customer_details: { email: "SAM_one@example.com" } } });
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.donationDispute });
    // A confirmation never answers for a dispute that is this account's.
    expect(await go(db, confirmed)).toEqual({ ok: false, error: DELETION_ERRORS.donationDispute });
    untouched(db);
  });

  it("goes ahead when the disputed donation is somebody else's, or its dispute has closed", async () => {
    const db = full();
    db.tables.donation_receipts = [
      disputed,
      { ...disputed, id: "d2", stripe_session_id: "cs_closed", dispute_closed_at: "2026-12-01" },
    ];
    stripe.session.mockResolvedValue({ ok: true, data: { customer_details: { email: "other@example.com" } } });
    expect(await go(db)).toEqual(done);
    expect(stripe.session.mock.calls.map(([id]) => id)).not.toContain("cs_closed");
  });

  it("refuses in its own words when Stripe does not answer, confirmed or not", async () => {
    const db = full();
    db.tables.donation_receipts = [disputed];
    const error = DELETION_ERRORS.donationUnread;
    expect(await loadDeletionTarget(db.admin, USER)).toMatchObject({ blocked: error, blockedOrderId: null });
    expect(await go(db)).toEqual({ ok: false, error });
    expect(await go(db, confirmed)).toEqual({ ok: false, error });
    untouched(db);
  });

  it("lets a dispute with no email through only when that dispute was confirmed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = full();
    db.tables.donation_receipts = [disputed];
    stripe.session.mockResolvedValue({ ok: true, data: { customer_details: null } });
    expect(await loadDeletionTarget(db.admin, USER)).toMatchObject({
      blocked: null,
      unmatchedDonations: [
        { id: "d1", amountCents: 2500, donatedAt: disputed.created_at, disputedAt: disputed.disputed_at },
      ],
    });
    const refused = { ok: false, error: DELETION_ERRORS.donationUnconfirmed };
    expect(await go(db)).toEqual(refused);
    // One that opened after the page was read was never shown to the admin.
    db.tables.donation_receipts.push({ ...disputed, id: "d2" });
    expect(await go(db, confirmed)).toEqual(refused);
    untouched(db);
    db.tables.donation_receipts.pop();
    expect(await go(db, confirmed)).toEqual(done);
  });

  it("ignores a card page opened in the other Stripe mode, which nothing here can close", async () => {
    const order = { id: "o7", user_id: USER, payment_method: "stripe", payment_status: "unpaid" };
    const live = full();
    live.tables.orders.push({ ...order, stripe_session_id: "cs_live_1" });
    expect(await go(live)).toEqual({ ok: false, error: DELETION_ERRORS.openCheckout });
    const test = full();
    test.tables.orders.push({ ...order, stripe_session_id: "cs_test_1" });
    expect(await go(test)).toEqual(done);
  });

  it.each([
    ["placed", { id: "o8", user_id: USER, payment_status: "paid" }],
    ["opened for payment", { id: "o1", payment_method: "stripe", payment_status: "unpaid", stripe_session_id: "cs_2" }],
  ])("keeps the account when an order is %s during the deletion, and the next run sees it", async (_, change) => {
    const db = full();
    db.afterRecord(() => {
      const same = db.tables.orders.find((o) => o.id === change.id);
      if (same) Object.assign(same, change);
      else db.tables.orders.push({ ...change });
    });
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.partial });
    expect(db.users[USER]).toBeDefined();
    expect(db.tables.account_deletions[0].failed_step).toBe("orders changed during the deletion");
    // The account stays, so its teams and rooms stay with it.
    expect(mockDraft.leaveAllRooms).not.toHaveBeenCalled();
    db.afterRecord(() => {});
    db.tables.orders.find((o) => o.id === change.id)!.payment_status = "paid";
    db.tables.order_admin_snapshots.push({ order_id: change.id });
    expect(await go(db)).toEqual(done);
    expect(db.tables.order_admin_snapshots).toEqual([{ order_id: "o2" }]);
  });
});

describe("the record of a deletion", () => {
  it("is written before anything is cleared, and holds no address and no order when finished", async () => {
    const db = full();
    await go(db);
    expect(db.log[0]).toBe("upsert account_deletions");
    expect(db.tables.account_deletions).toEqual([
      {
        account_id: USER,
        admin_id: ADMIN,
        state: "finished",
        failed_step: null,
        order_ids: [],
        started_at: expect.any(String),
        finished_at: expect.any(String),
      },
    ]);
  });

  it("stops with nothing deleted when it cannot be written", async () => {
    const db = full();
    db.fail.add("upsert account_deletions");
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.unrecorded });
    untouched(db);
  });

  it("names the step that stopped it, and lists it as unfinished", async () => {
    const db = full();
    db.fail.add("delete order_deliverables");
    expect(await go(db)).toEqual({ ok: false, error: DELETION_ERRORS.partial });
    expect(await listUnfinishedDeletions(db.admin)).toMatchObject([
      { accountId: USER, state: "started", failedStep: "reviews and Game Plan copies", orderIds: ["o1"] },
    ]);
  });
});

describe("the last pass", () => {
  it("removes a private trade saved in between, whose account id is already empty", async () => {
    const db = full();
    db.afterDelete(() => {
      db.tables.signal_check_analyses.push({ id: "late", user_id: null, is_public: false });
    });
    await go(db);
    expect(db.tables.signal_check_analyses.map((r) => r.id)).toEqual(["a2", "a3"]);
  });

  it("is tried again when a step fails once", async () => {
    const db = full();
    db.afterDelete(() => db.fail.add("list user-avatars"));
    vi.stubGlobal("setTimeout", (fn: () => void) => {
      db.fail.clear();
      fn();
    });
    expect(await go(db)).toEqual(done);
  });

  it("names the step after three tries, and can be finished later by account id", async () => {
    const db = full();
    db.afterDelete(() => {
      db.files["order-files"].push("orders/o1/d1/late.pdf");
      db.fail.add("list order-files");
    });
    expect(await go(db)).toEqual({ ok: true, failedStep: "order files" });
    expect(db.tables.account_deletions[0]).toMatchObject({
      state: "last_pass_failed",
      failed_step: "order files",
      order_ids: ["o1"],
    });

    db.fail.clear();
    expect(await go(db, { confirmation: EMAIL })).toEqual({ ok: false, error: DELETION_ERRORS.confirm });
    expect(await go(db, { confirmation: USER })).toEqual(done);
    expect(db.files["order-files"]).toEqual(["orders/o2/d2/review.pdf"]);
    expect(db.tables.account_deletions[0]).toMatchObject({ state: "finished", order_ids: [] });
    expect(await go(db, { confirmation: USER })).toEqual({ ok: false, error: DELETION_ERRORS.already });
  });
});

describe("a later run from the record", () => {
  /** An account that is gone, with an order of its own and one somebody else has now. */
  const gone = () => {
    const db = full();
    delete db.users[USER];
    db.tables.orders[0].user_id = null;
    db.tables.account_deletions = [
      { account_id: USER, state: "last_pass_failed", failed_step: "photo", order_ids: ["o1", "o2"] },
    ];
    return db;
  };

  it("leaves a stored order alone when it now has an owner", async () => {
    const db = gone();
    expect(await go(db, { confirmation: USER })).toEqual(done);
    expect(db.tables.order_deliverables).toEqual([{ order_id: "o2" }]);
    expect(db.files["order-files"]).toEqual(["orders/o2/d2/review.pdf"]);
  });

  it("stops when the owners cannot be read", async () => {
    const db = gone();
    db.fail.add("select orders");
    expect(await go(db, { confirmation: USER })).toEqual({ ok: false, error: DELETION_ERRORS.recordUnread });
    expect(db.log).toEqual([]);
  });
});

describe("a refusal by the database after the clearing", () => {
  it.each([
    ["active", [], DELETION_ERRORS.renewalAfter],
    [
      "canceled",
      [{ kind: "subscription_cancel_failed", subscription_id: "s1", created_at: "2026-12-02T00:00:00Z" }],
      DELETION_ERRORS.cancelPendingAfter,
    ],
  ])("says what to do when a renewal is %s by then", async (status, events, error) => {
    const db = full();
    const { deleteUser } = db.admin.auth.admin;
    db.admin.auth.admin.deleteUser = async (id: string) => {
      db.tables.membership_subscriptions = [{ id: "s1", user_id: USER, status }];
      db.tables.membership_events = events;
      db.fail.add("auth delete");
      return deleteUser(id);
    };
    expect(await go(db)).toEqual({ ok: false, error });
    expect(db.users[USER]).toBeDefined();
  });

  it("carries on when the account went although the answer was an error", async () => {
    const db = full();
    const { deleteUser } = db.admin.auth.admin;
    db.admin.auth.admin.deleteUser = async (id: string) => {
      await deleteUser(id);
      throw new Error("timeout");
    };
    expect(await go(db)).toEqual(done);
  });
});

describe("loadDeletionTarget", () => {
  it("counts paid orders nobody has delivered", async () => {
    const db = full();
    db.tables.orders.push({ id: "o3", user_id: USER, payment_status: "paid", fulfillment_status: "queued" });
    expect(await loadDeletionTarget(db.admin, USER)).toMatchObject({
      email: EMAIL,
      blocked: null,
      undeliveredOrders: 1,
    });
    untouched(db);
  });
});
