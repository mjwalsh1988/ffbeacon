import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

const requireAdmin = vi.fn();
const cancelSubscriptionNow = vi.fn();
const changeRenewalPlan = vi.fn();
let db = fakeDb();
let lookup: { data: unknown; error: { message: string } | null } = { data: [], error: null };
/** Runs as a free period is granted, to stand in for a paid grant arriving first. */
let onGrant: (() => void) | null = null;

/** The shared fake, plus the account search this code uses. */
function client() {
  const rpc = db.client.rpc.bind(db.client) as unknown as (
    name: string,
    args: unknown,
  ) => Promise<unknown>;
  return {
    rpc: async (name: string, args: unknown) => {
      if (name === "search_order_customers") return lookup;
      const run = onGrant;
      onGrant = null;
      run?.();
      return rpc(name, args);
    },
    from: db.client.from,
  };
}

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: client }));
vi.mock("@/lib/commerce/orders", () => ({ customerEmailFor: async () => "buyer@example.com" }));
vi.mock("@/lib/email/send", () => ({ sendEmail: async () => ({ ok: true, id: "e" }) }));
vi.mock("@/lib/membership/stripe", () => ({
  cancelSubscriptionNow,
  cancelRenewal: vi.fn(async () => ({ ok: true, atOnce: false, paidThrough: null })),
  resumeRenewal: vi.fn(async () => ({ ok: true })),
  changeRenewalPlan,
}));

const actions = await import("./actions");

const USER = "11111111-1111-4111-8111-111111111111";
const PERIOD = "22222222-2222-4222-8222-222222222222";

const period = (over: Record<string, unknown> = {}) => ({
  id: PERIOD,
  user_id: USER,
  plan: "monthly",
  starts_at: "2027-03-01T05:00:00.000Z",
  ends_at: "2027-04-01T04:00:00.000Z",
  season_year: null,
  source: "order",
  order_id: "o1",
  subscription_id: "s1",
  revoked_at: null,
  revoked_reason: null,
  updated_at: "2027-03-01T05:00:00.000Z",
  ...over,
});

const renewal = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  user_id: USER,
  plan: "monthly",
  status: "active",
  cancel_at_period_end: false,
  origin_order_id: "o1",
  ...over,
});

const periods = () => db.tables.membership_periods ?? [];
const events = () => db.tables.membership_events ?? [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-03-10T17:00:00Z"));
  vi.clearAllMocks();
  requireAdmin.mockResolvedValue({ userId: "admin-1" });
  cancelSubscriptionNow.mockResolvedValue(true);
  changeRenewalPlan.mockResolvedValue({ ok: true });
  db = fakeDb();
  lookup = { data: [{ user_id: USER, email: "Buyer@Example.com" }], error: null };
  onGrant = null;
});

describe("finding a member by email", () => {
  it("answers with the member's page, which holds no email", async () => {
    expect(await actions.findMemberAction(" buyer@example.com ")).toEqual({
      href: `/admin/membership/${USER}`,
    });
  });

  it("says so when no account matches or the text is no email", async () => {
    lookup = { data: [], error: null };
    expect(await actions.findMemberAction("nobody@example.com")).toEqual({
      error: "No member found. No account has that email address.",
    });
    expect(await actions.findMemberAction("buyer")).toEqual({
      error: "Enter the account's full email address.",
    });
  });

  it("does nothing for anyone but an admin", async () => {
    requireAdmin.mockRejectedValue(new Error("not found"));
    await expect(actions.findMemberAction("buyer@example.com")).rejects.toThrow("not found");
  });
});

describe("granting free access", () => {
  it("starts now for an account with no access", async () => {
    const result = await actions.grantMembershipAction({
      email: "buyer@example.com",
      length: "month",
      note: "thanks",
    });
    expect(result.ok).toBe(true);
    expect(periods()[0]).toMatchObject({
      plan: "comp",
      source: "admin",
      starts_at: "2027-03-10T17:00:00.000Z",
      ends_at: "2027-04-10T16:00:00.000Z",
    });
    expect(events()[0]).toMatchObject({
      kind: "comp_granted",
      actor: "admin",
      actor_user_id: "admin-1",
      note: "thanks",
    });
  });

  it("starts when the current access ends", async () => {
    db = fakeDb({ membership_periods: [period()] });
    expect((await actions.grantMembershipAction({ userId: USER, length: "month" })).ok).toBe(true);
    expect(periods()[1]).toMatchObject({ starts_at: "2027-04-01T04:00:00.000Z" });
  });

  it("refuses custom dates that overlap", async () => {
    db = fakeDb({ membership_periods: [period()] });
    const result = await actions.grantMembershipAction({
      userId: USER,
      length: "custom",
      startsOn: "2027-03-20",
      endsOn: "2027-05-01",
    });
    expect(result.ok).toBe(false);
    expect(periods()).toHaveLength(1);
  });

  it("goes after a period that arrived during the write", async () => {
    onGrant = () => (db.tables.membership_periods ??= []).push(period());
    expect((await actions.grantMembershipAction({ userId: USER, length: "month" })).ok).toBe(true);
    expect(periods()).toHaveLength(2);
    expect(periods().find((p) => p.plan === "comp")).toMatchObject({
      starts_at: "2027-04-01T04:00:00.000Z",
    });
    expect(events()[0]).toMatchObject({ period_id: periods()[1].id });
  });

  it("names the clash when custom dates are taken during the write", async () => {
    onGrant = () => (db.tables.membership_periods ??= []).push(period());
    const result = await actions.grantMembershipAction({
      userId: USER,
      length: "custom",
      startsOn: "2027-03-20",
      endsOn: "2027-05-01",
    });
    expect(result).toMatchObject({ error: expect.stringContaining("Those dates overlap") });
    expect(periods()).toHaveLength(1);
    expect(events()).toHaveLength(0);
  });

  it("says so when the write fails", async () => {
    db.failNext("grant_comp_period", "rpc");
    expect(await actions.grantMembershipAction({ userId: USER, length: "month" })).toEqual({
      ok: false,
      error: "The access was not saved. Try again.",
    });
    expect(periods()).toHaveLength(0);
  });

  it("stays a success when the renewal cannot be read after the write", async () => {
    db.failNext("membership_subscriptions", "select");
    expect(await actions.grantMembershipAction({ userId: USER, length: "month" })).toEqual({
      ok: true,
      message: expect.stringContaining("could not be checked"),
    });
    expect(periods()).toHaveLength(1);
  });

  it("says so when the history entry, and the note in it, was lost", async () => {
    db.failNext("membership_events", "insert");
    expect(await actions.grantMembershipAction({ userId: USER, length: "month", note: "x" })).toEqual({
      ok: true,
      message: expect.stringContaining("The history entry could not be saved"),
    });
  });

  it("keeps a failed lookup apart from no match", async () => {
    lookup = { data: null, error: { message: "down" } };
    const input = { email: "buyer@example.com", length: "month" };
    expect(await actions.grantMembershipAction(input)).toEqual({
      ok: false,
      error: "The account lookup failed. Try again.",
    });
    lookup = { data: [], error: null };
    expect(await actions.grantMembershipAction(input)).toEqual({
      ok: false,
      error: "No account has that email address.",
    });
    expect(periods()).toHaveLength(0);
  });
});

describe("extending", () => {
  it("adds a free period after the last one", async () => {
    db = fakeDb({ membership_periods: [period()] });
    expect((await actions.extendMembershipAction({ userId: USER, by: "days", days: 10 })).ok).toBe(
      true,
    );
    expect(periods()[1]).toMatchObject({
      plan: "comp",
      starts_at: "2027-04-01T04:00:00.000Z",
      ends_at: "2027-04-11T04:00:00.000Z",
    });
    expect(events()[0]).toMatchObject({ kind: "comp_extended", actor: "admin" });
  });

  it("adds time up to a new last day, and refuses one before the current end", async () => {
    db = fakeDb({ membership_periods: [period()] });
    const extend = (endsOn: string) => actions.extendMembershipAction({ userId: USER, by: "date", endsOn });
    expect(await extend("2027-03-20")).toMatchObject({
      ok: false,
      error: expect.stringContaining("after the current end"),
    });
    expect(periods()).toHaveLength(1);
    expect((await extend("2027-04-15")).ok).toBe(true);
    expect(periods()[1]).toMatchObject({
      starts_at: "2027-04-01T04:00:00.000Z",
      ends_at: "2027-04-16T04:00:00.000Z",
    });
  });

  it("refuses while the card renewal is on", async () => {
    db = fakeDb({ membership_periods: [period()], membership_subscriptions: [renewal()] });
    const result = await actions.extendMembershipAction({ userId: USER, by: "days", days: 10 });
    expect(result).toMatchObject({ error: expect.stringContaining("Grant free access") });
    expect(periods()).toHaveLength(1);
  });
});

describe("removing", () => {
  const seed = () =>
    fakeDb({
      membership_periods: [period()],
      membership_subscriptions: [renewal()],
      coupons: [{ id: "c1", source_order_id: "o1", is_active: true }],
    });

  it("cancels the renewal, revokes the period and switches off its code", async () => {
    db = seed();
    const result = await actions.removeMembershipAction({ userId: USER, periodId: "all" });
    expect(result.ok).toBe(true);
    expect(cancelSubscriptionNow).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "s1" }),
      "admin",
      { actor: "admin", actorUserId: "admin-1" },
    );
    expect(periods()[0]).toMatchObject({ revoked_reason: "admin" });
    expect(db.tables.coupons[0]).toMatchObject({ is_active: false });
    expect(events()[0]).toMatchObject({ kind: "period_revoked", actor: "admin" });
  });

  it("leaves the renewal on when the period removed is not the renewal's", async () => {
    const other = "33333333-3333-4333-8333-333333333333";
    db = fakeDb({
      membership_periods: [
        period(),
        period({ id: other, plan: "comp", source: "admin", order_id: null, subscription_id: null }),
      ],
      membership_subscriptions: [renewal()],
    });
    expect((await actions.removeMembershipAction({ userId: USER, periodId: other })).ok).toBe(true);
    expect(cancelSubscriptionNow).not.toHaveBeenCalled();
    expect(periods()[0]).toMatchObject({ revoked_at: null });
  });

  it("says the renewal was canceled when the access then could not be removed", async () => {
    db = seed();
    db.failNext("membership_periods", "update");
    expect(await actions.removeMembershipAction({ userId: USER, periodId: "all" })).toEqual({
      ok: false,
      error: "The renewal was canceled but the access was not removed. Try again.",
    });
  });

  it("removes nothing when the renewal cannot be canceled", async () => {
    db = seed();
    cancelSubscriptionNow.mockResolvedValue(false);
    expect((await actions.removeMembershipAction({ userId: USER, periodId: PERIOD })).ok).toBe(
      false,
    );
    expect(periods()[0]).toMatchObject({ revoked_at: null });
  });
});

describe("guards", () => {
  const calls = () => [
    actions.grantMembershipAction({ userId: USER, length: "month" }),
    actions.extendMembershipAction({ userId: USER, by: "days", days: 1 }),
    actions.removeMembershipAction({ userId: USER, periodId: "all" }),
    actions.setMembershipRenewalAction({ userId: USER, on: false }),
    actions.changeMembershipPlanAction({ userId: USER, plan: "monthly" }),
    actions.setMembershipCardBlockAction({ userId: USER, allowed: true, disputes: [] }),
  ];

  it("lets no one but an admin through", async () => {
    requireAdmin.mockRejectedValue(new Error("redirect"));
    for (const call of calls()) await expect(call).rejects.toThrow("redirect");
    expect(db.log).toEqual([]);
  });

  it("refuses bad input without reading or writing", async () => {
    const bad = await Promise.all([
      actions.grantMembershipAction({ userId: "x", length: "month" }),
      actions.grantMembershipAction({ userId: USER, length: "until", endsOn: "2027-02-30" }),
      actions.extendMembershipAction({ userId: USER, by: "days", days: 0 }),
      actions.removeMembershipAction({ userId: USER, periodId: "nope" }),
      actions.changeMembershipPlanAction({ userId: USER, plan: "comp" }),
      actions.setMembershipCardBlockAction({ userId: USER, allowed: "yes", disputes: [] }),
      actions.setMembershipCardBlockAction({ userId: "x", allowed: true, disputes: [] }),
      actions.setMembershipCardBlockAction({ userId: USER, allowed: true }),
    ]);
    for (const result of bad) expect(result.ok).toBe(false);
    expect(db.log).toEqual([]);
  });

  it("shows why a plan change was refused", async () => {
    db = fakeDb({ membership_subscriptions: [renewal({ plan: "season" })] });
    const message = "That plan is not on sale right now.";
    changeRenewalPlan.mockResolvedValue({ ok: false, reason: "failed", message });
    const input = { userId: USER, plan: "monthly" };
    expect(await actions.changeMembershipPlanAction(input)).toEqual({ ok: false, error: message });
    changeRenewalPlan.mockResolvedValue({ ok: false, reason: "failed" });
    expect(await actions.changeMembershipPlanAction(input)).toEqual({
      ok: false,
      error: "Stripe did not accept the change. Try again.",
    });
    expect(events()).toHaveLength(0);
  });

  it("writes the admin's note with a renewal change", async () => {
    db = fakeDb({ membership_subscriptions: [renewal()] });
    const result = await actions.setMembershipRenewalAction({
      userId: USER,
      on: false,
      note: "asked by email",
    });
    expect(result.ok).toBe(true);
    expect(events()[0]).toMatchObject({ kind: "admin_renewal_change", note: "asked by email" });
  });
});

describe("card payments after a lost chargeback", () => {
  const lost = {
    id: "o1",
    user_id: USER,
    dispute_id: "dp_1",
    dispute_status: "lost",
    context: { kind: "membership" },
  };
  const set = (allowed: boolean, note?: string, disputes = ["dp_1"]) =>
    actions.setMembershipCardBlockAction({ userId: USER, allowed, disputes, note });

  it("are not allowed for a chargeback the page did not show", async () => {
    db = fakeDb({ orders: [lost, { ...lost, id: "o2", dispute_id: "dp_2" }] });
    expect(await set(true)).toMatchObject({
      ok: false,
      error: expect.stringContaining("Reload the page"),
    });
    expect(events()).toEqual([]);
    expect(await set(true, "", ["dp_2", "dp_1"])).toMatchObject({ ok: true });
  });

  it("wait for an open chargeback, and the choice keeps its Stripe mode", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_abc123");
    db = fakeDb({ orders: [lost, { ...lost, id: "o2", dispute_id: "dp_2", dispute_status: "open" }] });
    expect(await set(true)).toMatchObject({
      ok: true,
      message: expect.stringContaining("by card again once the open chargeback closes."),
    });
    expect(events()[0].data).toEqual({ disputes: ["dp_1"], livemode: false });
    vi.unstubAllEnvs();
  });

  it("are allowed and turned off again, each with its history entry", async () => {
    db = fakeDb({ orders: [lost], membership_subscriptions: [renewal()] });
    expect(await set(true, "Bank error, they sent proof")).toMatchObject({
      ok: true,
      message: expect.stringContaining("Card payments are allowed."),
    });
    expect(events()[0]).toMatchObject({
      user_id: USER,
      kind: "card_block_lifted",
      actor: "admin",
      actor_user_id: "admin-1",
      note: "Bank error, they sent proof",
      data: { disputes: ["dp_1"] },
    });
    expect(await set(true)).toMatchObject({ ok: false, error: expect.stringContaining("already allowed") });

    events()[0].created_at = "2027-03-10T17:00:00Z";
    expect(await set(false)).toMatchObject({
      ok: true,
      message: expect.stringContaining("A card renewal is still on and will charge."),
    });
    expect(events()[1]).toMatchObject({ kind: "card_block_restored", actor: "admin" });
    events()[1].created_at = "2027-03-10T17:05:00Z";
    expect(await set(false)).toMatchObject({ ok: false, error: expect.stringContaining("already off") });
    expect(events()).toHaveLength(2);
  });

  it("have nothing to allow without a lost chargeback", async () => {
    db = fakeDb({ orders: [{ ...lost, dispute_status: "won" }] });
    expect(await set(true)).toMatchObject({ ok: false });
    expect(events()).toEqual([]);
  });

  it("stay off, and say so, when the choice cannot be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db = fakeDb({ orders: [lost] });
    db.failNext("membership_events", "insert");
    expect(await set(true)).toEqual({ ok: false, error: "The change was not saved. Try again." });
  });

  it("keep the admin from turning a renewal on before they are allowed", async () => {
    db = fakeDb({
      orders: [lost],
      membership_subscriptions: [
        renewal({ cancel_at_period_end: true, current_period_end: "2027-04-01T04:00:00.000Z" }),
      ],
    });
    expect(await actions.setMembershipRenewalAction({ userId: USER, on: true })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Allow card payments on the member's page first."),
    });
  });
});
