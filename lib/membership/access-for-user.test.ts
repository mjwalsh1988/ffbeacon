/** The access question about one account, asked with no session. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { hasFeatureAccessForUser, readFeatureAccessForUser } from "./access";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { fakeDb } from "./test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./test-db").fakeDb>,
  suspended: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    throw new Error("a session was asked for");
  },
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => false }));
vi.mock("@/lib/account-tracking/suspension", () => ({ isAccountSuspended: async () => h.suspended }));

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const settings = (startsOn: string) => ({
  membership_settings: [{ id: "global", settings: { programStartsOn: startsOn, sales: { enabled: true } } }],
});
const period = (over: object = {}) => ({
  id: "per",
  user_id: "u",
  plan: "monthly",
  starts_at: at(-10),
  ends_at: at(10),
  order_id: "o",
  revoked_at: null,
  ...over,
});
const ask = (userId = "u") => hasFeatureAccessForUser(userId, "game-plan");

beforeEach(() => {
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.suspended = false;
  h.db = fakeDb({ ...settings("2020-01-01"), membership_periods: [period()] });
});

describe("hasFeatureAccessForUser", () => {
  it("is yes for that member and no for anybody else", async () => {
    expect(await ask()).toBe(true);
    expect(await ask("other")).toBe(false);
  });

  it("is no once the period has ended or was taken back", async () => {
    h.db = fakeDb({ ...settings("2020-01-01"), membership_periods: [period({ ends_at: at(-1) })] });
    expect(await ask()).toBe(false);
    h.db = fakeDb({ ...settings("2020-01-01"), membership_periods: [period({ revoked_at: at(-1) })] });
    expect(await ask()).toBe(false);
  });

  it("keeps a declined renewal in for the grace days, and no longer", async () => {
    const declined = (days: number) =>
      fakeDb({
        ...settings("2020-01-01"),
        membership_periods: [period({ ends_at: at(-days) })],
        membership_subscriptions: [
          { id: "s", user_id: "u", plan: "monthly", status: "past_due", origin_order_id: "o", past_due_since: at(-days) },
        ],
      });
    h.db = declined(1);
    expect(await ask()).toBe(true);
    h.db = declined(60);
    expect(await ask()).toBe(false);
  });

  it("is yes for an admin", async () => {
    h.db = fakeDb({ ...settings("2020-01-01"), user_preferences: [{ user_id: "u", is_admin: true }] });
    expect(await ask()).toBe(true);
  });

  it("is no for a suspended member", async () => {
    h.suspended = true;
    expect(await ask()).toBe(false);
  });

  it("is no when a read fails, and says the read failed to a caller that asks", async () => {
    const read = (userId = "u") => readFeatureAccessForUser(userId, "game-plan");
    h.db.failNext("membership_periods", "select");
    expect(await ask()).toBe(false);
    h.db.failNext("membership_periods", "select");
    expect(await read()).toBe("unknown");
    // Only the admin question failed, so a member is still a yes.
    h.db.failNext("user_preferences", "select");
    expect(await read()).toBe("yes");
    h.db.failNext("user_preferences", "select");
    expect(await ask("other")).toBe(false);
    h.db.failNext("user_preferences", "select");
    expect(await read("other")).toBe("unknown");
    expect(await read("other")).toBe("no");
  });

  it("is yes for everyone before the feature is premium", async () => {
    h.db = fakeDb(settings("2099-01-01"));
    expect(await ask("other")).toBe(true);
  });
});
