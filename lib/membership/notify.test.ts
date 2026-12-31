/** Claiming, releasing and finding again the membership emails. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendMembershipEmail, unsentMembershipEmails } from "./notify";
import { fakeDb } from "./test-db";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email/send", () => ({ sendEmail: send }));
vi.mock("@/lib/commerce/orders", () => ({ customerEmailFor: async () => "member@example.com" }));
vi.mock("@/lib/commerce/notify", () => ({ adminEmailFor: () => "admin@example.com" }));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const attempt = (id: string, status: string, age: number, key = "ended:s1") => ({
  id,
  kind: "email_sent",
  subscription_id: "s1",
  title: `Email ${status}: Ended`,
  created_at: ago(age),
  data: { template: "membership_ended", key, status },
});
const args = {
  userId: "u1",
  subscriptionId: "s1",
  template: "membership_ended" as const,
  key: "ended:s1",
  email: { subject: "Ended", html: "", text: "" },
};

beforeEach(() => {
  send.mockReset().mockResolvedValue({ ok: true, id: "e" });
});

describe("sendMembershipEmail", () => {
  it("takes over a claim whose run died, and sends once", async () => {
    const d = fakeDb({ membership_events: [attempt("old", "sending", 20 * MINUTE)] });
    await sendMembershipEmail(d.client, args);
    await sendMembershipEmail(d.client, args);
    expect(send).toHaveBeenCalledTimes(1);
    expect(d.tables.membership_events[0]).toMatchObject({
      title: "Email failed: Ended",
      data: { key: "ended:s1", status: "failed" },
    });
    expect(d.tables.membership_events[1]).toMatchObject({ data: { status: "sent" } });
  });

  it.each([
    ["a fresh claim", "sending", 5 * MINUTE],
    ["a sent email", "sent", 2 * DAY],
  ])("leaves %s alone", async (_what, status, age) => {
    const d = fakeDb({ membership_events: [attempt("a", status, age)] });
    await sendMembershipEmail(d.client, args);
    expect(send).not.toHaveBeenCalled();
    expect(d.tables.membership_events).toEqual([attempt("a", status, age)]);
  });
});

describe("an email about a change the admin made", () => {
  const change = {
    ...args,
    subscriptionId: null,
    template: "admin_renewal_off" as const,
    key: "admin-season-off:o1",
  };

  it("goes out once with no renewal to name", async () => {
    const d = fakeDb({ membership_events: [] });
    await sendMembershipEmail(d.client, change);
    await sendMembershipEmail(d.client, change);
    expect(send).toHaveBeenCalledTimes(1);
    expect(d.tables.membership_events).toEqual([
      expect.objectContaining({
        subscription_id: null,
        data: expect.objectContaining({ template: "admin_renewal_off", status: "sent" }),
      }),
    ]);
  });

  it("is not picked up by the hourly run when it fails", async () => {
    send.mockResolvedValue({ ok: false, skipped: false, error: "down" });
    const d = fakeDb({ membership_events: [] });
    await sendMembershipEmail(d.client, { ...change, subscriptionId: "s1" });
    expect(d.tables.membership_events[0]).toMatchObject({ data: { status: "failed" } });
    expect(await unsentMembershipEmails(d.client, new Date())).toEqual([]);
  });
});

describe("unsentMembershipEmails", () => {
  const keys = async (...events: Array<ReturnType<typeof attempt>>) =>
    (await unsentMembershipEmails(fakeDb({ membership_events: events }).client, new Date(NOW))).map(
      (e) => e.key,
    );

  it("finds a failed email and a claim that was cut off", async () => {
    expect(
      await keys(attempt("a", "failed", DAY, "one"), attempt("b", "sending", 2 * HOUR, "two")),
    ).toEqual(["one", "two"]);
  });

  it("skips one that went out later, one being sent and one that was skipped", async () => {
    expect(
      await keys(
        attempt("a", "failed", DAY, "one"),
        attempt("b", "sent", HOUR, "one"),
        attempt("c", "sending", 5 * MINUTE, "two"),
        attempt("d", "skipped", DAY, "three"),
      ),
    ).toEqual([]);
  });

  it("gives up three days after the first attempt, however recent the last", async () => {
    expect(await keys(attempt("a", "failed", 3 * DAY + HOUR), attempt("b", "failed", HOUR))).toEqual(
      [],
    );
  });

  it("finds a member's own change by its new key only, even with no renewal to name", async () => {
    const change = (key: string) => ({
      ...attempt("a", "failed", DAY, key),
      user_id: "u1",
      subscription_id: null,
      data: { template: "renewal_canceled", key, status: "failed" },
    });
    const d = fakeDb({
      membership_events: [change("renewal_canceled:season:o1:5"), change("season-stopped:o1")],
    });
    expect(await unsentMembershipEmails(d.client, new Date(NOW))).toEqual([
      {
        key: "renewal_canceled:season:o1:5",
        template: "renewal_canceled",
        userId: "u1",
        subscriptionId: null,
        firstAt: ago(DAY),
      },
    ]);
  });

  it("reads past one page", async () => {
    const many = Array.from({ length: 1100 }, (_, i) =>
      attempt(`e${String(i).padStart(4, "0")}`, "failed", DAY, `k${i}`),
    );
    expect(await keys(...many)).toHaveLength(1100);
  });
});
