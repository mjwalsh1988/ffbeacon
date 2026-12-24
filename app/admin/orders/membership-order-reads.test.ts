import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/membership/grants", () => ({ CREDIT_KEPT_KIND: "credit_for_kept_access" }));

const { loadMembershipNotices } = await import("./membership-order-reads");

type Row = { id: string; kind: string; title: string; note: string | null; created_at: string };
const NOW = new Date("2027-05-15T16:00:00Z");

let period: Record<string, unknown> | null;
let events: Row[];
let failing: string | null;

/** Filters by kind, sorts and limits as the database does. */
function from(table: string) {
  let kinds: string[] = [];
  let newestFirst = false;
  const error = failing === table ? { message: "down" } : null;
  const query: Record<string, unknown> = {
    select: () => query,
    eq: () => query,
    in: (_column: string, values: string[]) => {
      kinds = values;
      return query;
    },
    order: (_column: string, options?: { ascending: boolean }) => {
      newestFirst = options?.ascending === false;
      return query;
    },
    maybeSingle: async () => ({ data: error ? null : period, error }),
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
