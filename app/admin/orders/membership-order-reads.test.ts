import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/membership/grants", () => ({
  CREDIT_DISPUTED_KIND: "credit_disputed",
  CREDIT_KEPT_KIND: "credit_for_kept_access",
  REVIEW_USED_LATE_KIND: "review_used_after_pricing",
}));

const { loadMembershipNotices } = await import("./membership-order-reads");

type Row = { id: string; kind: string; title: string; note: string | null; created_at: string };
const NOW = new Date("2027-05-15T16:00:00Z");

let period: Record<string, unknown> | null;
let events: Row[];
let failing: string | null;
let coupon: { id: string } | null;

/** Filters by kind, sorts and limits as the database does. */
function from(table: string) {
  let kinds: string[] = [];
  let newestFirst = false;
  const error = failing === table ? { message: "down" } : null;
  const query: Record<string, unknown> = {
    select: () => query,
    eq: () => query,
    neq: () => query,
    in: (_column: string, values: string[]) => {
      kinds = values;
      return query;
    },
    order: (_column: string, options?: { ascending: boolean }) => {
      newestFirst = options?.ascending === false;
      return query;
    },
    maybeSingle: async () => ({
      data: error ? null : table === "coupons" ? coupon : period,
      error,
    }),
    limit: async (n: number) => {
      const rows = events
        .filter((e) => kinds.includes(e.kind))
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      return { data: error ? null : (newestFirst ? rows.reverse() : rows).slice(0, n), error };
    },
  };
  return query;
}

let serial = 0;
const event = (kind: string, title: string, note: string | null = null): Row => ({
  id: `e${(serial += 1)}`,
  kind,
  title,
  note,
  created_at: new Date(NOW.getTime() - 1e9 + serial * 60_000).toISOString(),
});

const load = (over: Record<string, unknown> = {}) =>
  loadMembershipNotices(
    { from } as never,
    { id: "o1", user_id: "u1", payment_status: "paid", ...over } as never,
    NOW,
  );
const kindsOf = async (over?: Record<string, unknown>) => (await load(over)).map((n) => n.kind);

beforeEach(() => {
  period = { ends_at: "2027-06-01T00:00:00Z", revoked_at: null };
  events = [];
  failing = null;
  coupon = null;
});

describe("an included review code that was not made", () => {
  beforeEach(() => {
    events = [event("code_not_issued", "Included review code NOT issued")];
  });

  it("is said while none exists, in place of the recorded event", async () => {
    const [notice, ...rest] = await load();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      kind: "code_missing",
      title: "This order includes a team review code that was not made",
      onMemberPage: true,
    });
    expect(notice.note).toContain("Do not create one by hand");
  });

  it("goes away once a code exists, after a refund, and after the access is removed", async () => {
    coupon = { id: "c1" };
    expect(await load()).toEqual([]);
    coupon = null;
    expect(await kindsOf({ payment_status: "refunded" })).toEqual(["access_still_on"]);
    period = { ends_at: "2027-06-01T00:00:00Z", revoked_at: "2027-05-10T00:00:00Z" };
    expect(await load()).toEqual([]);
  });

  it.each(["code_not_issued", "code_waiting_dispute"])(
    "says none is made under an open chargeback, after a %s",
    async (kind) => {
      events = [event(kind, "t")];
      const notice = (await load({ dispute_status: "open" })).find((n) => n.kind === "code_missing");
      expect(notice?.note).toContain("No code is made while this payment has an open chargeback.");
    },
  );

  it("throws when the code cannot be read", async () => {
    failing = "coupons";
    await expect(load()).rejects.toThrow("down");
  });
});

describe("a paid order", () => {
  it("shows nothing when its access was given", async () => {
    expect(await load()).toEqual([]);
  });

  it("with no access says so, with what went wrong", async () => {
    period = null;
    events = [event("fulfillment_failed", "The grant step failed", "timeout")];
    const [notice, ...rest] = await load();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({ kind: "no_access", onMemberPage: true });
    expect(notice.note).toContain("The hourly check tries again.");
    expect(notice.note).toContain("What went wrong: timeout");
  });

  it("with no access says so even when no event was written", async () => {
    period = null;
    expect(await kindsOf()).toEqual(["no_access"]);
  });

  it("does not promise that a retry settles a credit conflict", async () => {
    period = null;
    events = [event("credit_conflict", "Not granted")];
    const notices = await load();
    expect(notices.map((n) => n.kind)).toEqual(["no_access", "credit_conflict"]);
    expect(notices[0].note).toContain("trying again does not help");
  });

  it("says access waits while the credited payment is disputed, until it is given", async () => {
    period = null;
    events = [
      event("credit_disputed", "Access is waiting"),
      event("fulfillment_failed", "The grant step failed", "open chargeback"),
    ];
    const [notice, ...rest] = await load();
    expect(rest).toEqual([]);
    expect(notice.kind).toBe("no_access");
    expect(notice.note).toContain("While that is open no access is given.");
    // The order is still granted on a win, however late, so a full grant would double it.
    expect(notice.note).toContain("give only a short bridge");
    expect(notice.note).not.toContain("30 days");
    expect(notice.note).not.toContain("nothing more is needed");
    // Lost since, in full or in part.
    events.push(event("credit_conflict", "Not granted"));
    expect((await load())[0].note).toContain("a payment that has since lost a chargeback");
    events = [event("credit_disputed", "Access is waiting")];
    period = { ends_at: "2027-06-01T00:00:00Z", revoked_at: null };
    expect(await load()).toEqual([]);
  });

  it("says a monthly charge inside a season pass is owed no access", async () => {
    period = null;
    events = [event("monthly_inside_season", "Not granted")];
    const [notice, ...rest] = await load();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      kind: "no_access",
      title: "Monthly was charged for time a season pass already covers",
      onMemberPage: true,
    });
    expect(notice.note).toContain("Turn the monthly renewal off");
    expect(notice.note).toContain("refund this order if nothing was owed");
    expect(notice.note).not.toContain("grant the access by hand");
    // Granted later, because the pass was refunded.
    period = { ends_at: "2027-06-01T00:00:00Z", revoked_at: null };
    expect(await load()).toEqual([]);
  });

  it("lists each step still failing once, and none finished since", async () => {
    events = Array.from({ length: 80 }, () => event("fulfillment_failed", "The code step failed"));
    events.push(event("fulfillment_failed", "The renewal step failed"));
    expect((await load()).map((n) => n.title)).toEqual([
      "The renewal step failed",
      "The code step failed",
    ]);
    events.push(event("fulfillment_completed", "Finished after an earlier failure"));
    expect(await load()).toEqual([]);
  });

  it("of a deleted account is not reported", async () => {
    period = null;
    expect(await kindsOf({ user_id: null })).toEqual([]);
  });
});

describe("a refunded order", () => {
  const refunded = { payment_status: "refunded" };

  it("whose access is still on says so", async () => {
    expect(await kindsOf(refunded)).toEqual(["access_still_on"]);
  });

  it("shows nothing once the access is off or over", async () => {
    period = { ends_at: "2027-06-01T00:00:00Z", revoked_at: "2027-05-10T00:00:00Z" };
    expect(await kindsOf(refunded)).toEqual([]);
    period = { ends_at: "2027-05-01T00:00:00Z", revoked_at: null };
    expect(await kindsOf(refunded)).toEqual([]);
  });

  it("shows a step that failed after the refund until a later run finishes it", async () => {
    period = { ends_at: "2027-06-01T00:00:00Z", revoked_at: "2027-05-10T00:00:00Z" };
    events = [event("revoke_failed", "After a refund, the review code step failed.", "timeout")];
    const [notice] = await load(refunded);
    expect(notice).toMatchObject({ kind: "revoke_failed", onMemberPage: true });
    expect(notice.note).toContain("The hourly check tries again.");
    expect(notice.note).toContain("What went wrong: timeout");
    events.push(event("fulfillment_completed", "Finished after an earlier failure"));
    expect(await kindsOf(refunded)).toEqual(["revoke_failed"]);
    events.push(event("revoke_completed", "Finished after an earlier failure"));
    expect(await kindsOf(refunded)).toEqual([]);
  });
});

it("throws when either read fails, so the page can say so", async () => {
  for (const table of ["membership_periods", "membership_events"]) {
    failing = table;
    await expect(load()).rejects.toThrow("down");
  }
});

describe("an open chargeback", () => {
  const db = (renewal: Record<string, unknown> | null) => ({
    from: (table: string) => {
      if (table !== "membership_subscriptions") return from(table);
      const query: Record<string, unknown> = {};
      for (const step of ["select", "eq", "neq", "order"]) query[step] = () => query;
      query.limit = async () => ({ data: renewal ? [renewal] : [], error: null });
      return query;
    },
  });
  const note = async (renewal: Record<string, unknown> | null) => {
    const order = { id: "o1", user_id: "u1", payment_status: "paid", dispute_status: "open" };
    const notices = await loadMembershipNotices(db(renewal) as never, order as never, NOW);
    expect(notices.map((n) => n.kind)).toEqual(["chargeback_renewal"]);
    return notices[0].note;
  };

  it("says the renewal was stopped for it", async () => {
    expect(
      await note({ renewal_held_at: NOW.toISOString(), cancel_at_period_end: true }),
    ).toContain("Stopped because a chargeback is open.");
  });

  it("says when the stop is still owed, was not ours, or has nothing to stop", async () => {
    expect(
      await note({ renewal_held_at: NOW.toISOString(), cancel_at_period_end: false }),
    ).toContain("Stripe has not confirmed the stop");
    expect(await note({ renewal_held_at: null, cancel_at_period_end: true })).toContain(
      "already off",
    );
    expect(await note(null)).toContain("no card renewal running");
  });
});

describe("a lost chargeback", () => {
  it("says card payments are off until the admin allows them", async () => {
    const { fakeDb } = await import("@/lib/membership/test-db");
    const db = fakeDb({
      orders: [
        { id: "o1", user_id: "u1", dispute_id: "dp_1", dispute_status: "lost", context: { kind: "membership" } },
      ],
    });
    const order = { id: "o1", user_id: "u1", payment_status: "refunded", dispute_status: "lost" };
    const kinds = async () =>
      (await loadMembershipNotices(db.client, order as never, NOW)).map((n) => n.kind);
    expect(await kinds()).toEqual(["card_block"]);
    db.tables.membership_events.push({
      user_id: "u1",
      kind: "card_block_lifted",
      data: { disputes: ["dp_1"] },
    });
    expect(await kinds()).toEqual([]);
  });
});
