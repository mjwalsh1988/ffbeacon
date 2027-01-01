/** The decision table of who may use ranking boards in a mock draft (plan 12.19, 21.3). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";
import { readBoardAccess } from "./board-access";

const h = vi.hoisted(() => ({
  premium: true,
  period: false,
  periodsFail: false,
  settingsFail: false,
  admin: false,
  publisher: false,
  suspended: false,
  sales: true,
  permissionFails: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/account-tracking/suspension", () => ({ isAccountSuspended: async () => h.suspended }));
vi.mock("@/lib/supabase/server", () => {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { is_admin: h.admin }, error: null }),
  };
  return { createAdminClient: () => ({ from: () => query }), createClient: async () => ({}) };
});
// settingsFail runs the real loader over a database that cannot be read.
vi.mock("@/lib/membership/settings", async (original) => {
  const real = await original<typeof import("@/lib/membership/settings")>();
  const down = { select: () => down, eq: () => down, maybeSingle: async () => ({ data: null, error: { message: "down" } }) };
  return {
    loadMembershipSettings: async () =>
      h.settingsFail
        ? real.loadMembershipSettings({ from: () => down } as never)
        : mergeMembershipSettings({
            sales: { enabled: h.sales },
            features: { "mock-draft-boards": { premium: h.premium } },
          }),
  };
});
vi.mock("@/lib/membership/store", () => ({
  loadPeriods: async () => {
    if (h.periodsFail) throw new Error("down");
    return h.period
      ? [{ id: "p", startsAt: "2027-02-01T05:00:00Z", endsAt: "2028-02-01T05:00:00Z", revokedAt: null }]
      : [];
  },
}));
// The real rule: an owner account passes every permission check. permissionFails
// runs the real check over tables that cannot be read.
vi.mock("@/lib/permissions/check", async (original) => {
  const real = await original<typeof import("@/lib/permissions/check")>();
  return {
    hasPermissionForUser: async (id: string, key: "mock_draft.publish_board") =>
      h.permissionFails
        ? real.hasPermissionForUser(id, key)
        : key === "mock_draft.publish_board" && (h.admin || h.publisher),
  };
});
vi.mock("@/lib/supabase/admin", () => {
  const down = {
    select: () => down,
    eq: () => down,
    maybeSingle: async () => ({ data: null, error: { message: "down" } }),
  };
  return { createAdminClient: () => ({ from: () => down }) };
});

beforeEach(() => {
  Object.assign(h, {
    premium: true,
    period: false,
    periodsFail: false,
    settingsFail: false,
    admin: false,
    publisher: false,
    suspended: false,
    sales: true,
    permissionFails: false,
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-03-10T17:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

const ask = () => readBoardAccess("u");

describe("readBoardAccess", () => {
  it("lets everyone in before the paywall start date", async () => {
    vi.setSystemTime(new Date("2027-01-31T12:00:00Z"));
    expect(await ask()).toBe("yes");
  });

  it("lets everyone in while the switch is off", async () => {
    h.premium = false;
    expect(await ask()).toBe("yes");
  });

  it("refuses a free account from the start date", async () => {
    expect(await ask()).toBe("no");
  });

  it.each(["period", "publisher", "admin"] as const)("lets in a reader with %s", async (who) => {
    h[who] = true;
    expect(await ask()).toBe("yes");
  });

  it("answers unknown, not member, when membership cannot be read", async () => {
    h.periodsFail = true;
    expect(await ask()).toBe("unknown");
  });

  // The loader never throws: with no good copy it takes the program as started.
  it("refuses a free account when the settings were never read, even before the start date", async () => {
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
    h.settingsFail = true;
    expect(await ask()).toBe("no");
  });

  it("still lets a publisher in when membership cannot be read", async () => {
    h.periodsFail = true;
    h.publisher = true;
    expect(await ask()).toBe("yes");
  });

  it.each(["free", "paid"])("refuses a suspended %s account", async (who) => {
    h.suspended = true;
    h.period = who === "paid";
    expect(await ask()).toBe("no");
  });

  // The boards and order routes refuse a suspended account before they ask here.
  it("answers yes for a suspended publisher, whom the route has already refused", async () => {
    h.suspended = true;
    h.publisher = true;
    expect(await ask()).toBe("yes");
  });

  it("starts at Eastern midnight on February 1, 2027", async () => {
    vi.setSystemTime(new Date("2027-02-01T04:59:59Z"));
    expect(await ask()).toBe("yes");
    vi.setSystemTime(new Date("2027-02-01T05:00:00Z"));
    expect(await ask()).toBe("no");
  });

  it("still refuses a free account after the date while sales are off", async () => {
    h.sales = false;
    expect(await ask()).toBe("no");
  });

  // An unpaid order gives no paid period, and this rule reads only periods.
  it("refuses an account whose membership order is still pending", async () => {
    expect(await ask()).toBe("no");
  });

  it("counts a permission that cannot be read as not held", async () => {
    h.publisher = true;
    h.permissionFails = true;
    expect(await ask()).toBe("no");
  });
});
