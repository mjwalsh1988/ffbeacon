import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveProduct, type ProductInput } from "@/lib/commerce/products";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import { fakeDb } from "./test-db";

const load = vi.fn();
const strict = vi.fn();
const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./test-db").fakeDb>,
  access: {} as Record<string, unknown>,
  mockDraft: false as boolean | "fails",
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => {
    if (h.mockDraft === "fails") throw new Error("down");
    return h.mockDraft;
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("./settings", () => ({
  loadMembershipSettings: () => load(),
  loadMembershipSettingsStrict: () => strict(),
}));
vi.mock("./access", () => ({ getMembershipAccess: async () => h.access }));
vi.mock("@/lib/commerce/offer", () => ({
  loadOfferState: async () => ({ products: [], settings: {}, availability: { open: false, reason: "closed" } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => h.db.client,
  createClient: async () => h.db.client,
}));

import { loadAdReader, loadAdWindow, loadBoardBenefit, loadHomeAd, loadHomeStrip, loadMembershipCost, loadMockBoardCost, loadMockBoards, loadMembershipCostOrNull } from "./ad-state";

const settings = (sales: boolean, premium = true, programStartsOn = "2027-02-01", boards = false) => ({
  ...structuredClone(DEFAULT_MEMBERSHIP_SETTINGS),
  sales: { enabled: sales },
  programStartsOn,
  features: { "game-plan": { premium }, "ranking-boards": { premium: boards } },
});
const BEFORE = new Date("2027-01-15T12:00:00Z");
const AFTER = new Date("2027-02-02T12:00:00Z");

const monthlyRow = {
  id: "m",
  slug: "beacon-plus-monthly",
  family: "beacon-plus",
  membership_plan: "monthly",
  features: [],
  placements: [],
  price_cents: 799,
  is_active: true,
};

beforeEach(() => {
  load.mockReset();
  bustMemo("commerce:");
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.db = fakeDb({ products: [monthlyRow] });
  h.access = { signedIn: true, userId: "u", isAdmin: false, isMember: false };
  h.mockDraft = false;
});

describe("loadAdWindow", () => {
  it("is before until the paywall date, then on", async () => {
    load.mockResolvedValue(settings(true));
    expect(await loadAdWindow(BEFORE)).toEqual({ state: "before", startDate: "February 1, 2027" });
    expect((await loadAdWindow(AFTER))?.state).toBe("on");
  });

  it("is null with sales off, the switch off, or a failed read", async () => {
    load.mockResolvedValue(settings(false));
    expect(await loadAdWindow(AFTER)).toBeNull();
    load.mockResolvedValue(settings(true, false));
    expect(await loadAdWindow(BEFORE)).toBeNull();
    load.mockRejectedValue(new Error("down"));
    expect(await loadAdWindow(BEFORE)).toBeNull();
  });
});

describe("loadMembershipCost", () => {
  it("follows the switch and the date in the settings", async () => {
    load.mockResolvedValue(settings(true, true, "2027-03-01"));
    expect(await loadMembershipCost(BEFORE)).toContain("free until March 1, 2027");
    expect(await loadMembershipCost(new Date("2027-03-02T12:00:00Z"))).toBe(
      "The Game Plan is part of Beacon Plus, a paid membership.",
    );
    load.mockResolvedValue(settings(true, false));
    expect(await loadMembershipCost(AFTER)).toBe("The Game Plan is free with an account.");
  });

  it("has a strict form that is null when the settings cannot be read", async () => {
    load.mockResolvedValue(settings(true, true, "2020-01-01"));
    strict.mockRejectedValueOnce(new Error("down"));
    expect(await loadMembershipCostOrNull()).toBeNull();
    strict.mockResolvedValueOnce(settings(true, false));
    expect(await loadMembershipCostOrNull()).toBe("The Game Plan is free with an account.");
  });
});

describe("ranking boards in mock drafts", () => {
  const mock = (premium = true) => {
    const base = settings(true);
    return { ...base, features: { ...base.features, "mock-draft-boards": { premium } } };
  };

  it("is not mentioned while mock drafts are off or the switch cannot be read", async () => {
    load.mockResolvedValue(mock());
    for (const off of [false, "fails"] as const) {
      h.mockDraft = off;
      expect(await loadMembershipCost(BEFORE)).not.toMatch(/mock draft/i);
      expect(await loadMembershipCost(AFTER)).not.toMatch(/mock draft/i);
    }
  });

  it("is priced for both sides of the paywall date while mock drafts are on", async () => {
    load.mockResolvedValue(mock());
    h.mockDraft = true;
    expect(await loadMembershipCost(BEFORE)).toContain(
      "Mock drafts are free with an account. Until February 1, 2027, everyone can use their own rankings, or a staff member's, in them. From that date you need Beacon Plus to do that.",
    );
    expect(await loadMembershipCost(AFTER)).toContain(
      "Mock drafts are free with an account. You need Beacon Plus to use your own rankings, or a staff member's, in them.",
    );
  });

  it("is not sold while its own switch is off", async () => {
    load.mockResolvedValue(mock(false));
    h.mockDraft = true;
    expect(await loadMembershipCost(AFTER)).not.toMatch(/mock draft/i);
  });
});

describe("the ranking board limit in the ads", () => {
  const boards = (sales = true) => settings(sales, true, "2027-02-01", true);

  it("is priced beside the Game Plan while its switch is on", async () => {
    load.mockResolvedValue(boards());
    expect(await loadMembershipCost(BEFORE)).toBe(
      "The Game Plan is free until February 1, 2027. From that date it is part of Beacon Plus, a paid membership. An account can have up to 25 ranking boards until February 1, 2027. From that date a free account can have 2, and Beacon Plus has up to 25.",
    );
    expect(await loadMembershipCost(AFTER)).toBe(
      "The Game Plan is part of Beacon Plus, a paid membership. A free account can have 2 ranking boards. Beacon Plus has up to 25.",
    );
  });

  it("has its own window, which needs sales on too", async () => {
    load.mockResolvedValue(boards());
    expect((await loadAdWindow(AFTER, "ranking-boards"))?.state).toBe("on");
    expect(await loadBoardBenefit()).toBe(25);
    load.mockResolvedValue(boards(false));
    expect(await loadAdWindow(AFTER, "ranking-boards")).toBeNull();
    load.mockResolvedValue(settings(true));
    expect(await loadAdWindow(AFTER, "ranking-boards")).toBeNull();
    expect(await loadBoardBenefit()).toBeNull();
  });
});

describe("loadHomeAd", () => {
  const productReads = () => h.db.log.filter((l) => l.table === "products" && l.op === "select").length;

  it("reads the price once for many visits, and again after an admin save", async () => {
    load.mockResolvedValue(settings(true, true, "2020-01-01"));
    expect(await loadHomeAd()).toMatchObject({ variant: "after", monthlyCents: 799 });
    await loadHomeAd();
    expect(productReads()).toBe(1);
    await saveProduct(h.db.client, {
      slug: "beacon-plus-monthly",
      name: "Monthly",
      features: [],
      priceCents: 899,
      isActive: true,
    } as unknown as ProductInput);
    expect(await loadHomeAd()).toMatchObject({ monthlyCents: 899 });
  });

  it("reads no price before the paywall date, when none is shown", async () => {
    load.mockResolvedValue(settings(true, true, "2099-01-01"));
    expect(await loadHomeAd()).toMatchObject({ variant: "before" });
    expect(productReads()).toBe(0);
  });

  it("shows nothing when the price cannot be read, and does not keep the failure", async () => {
    load.mockResolvedValue(settings(true, true, "2020-01-01"));
    h.db.failNext("products", "select");
    expect(await loadHomeAd()).toBeNull();
    expect(await loadHomeAd()).toMatchObject({ monthlyCents: 799 });
  });
});

describe("loadHomeStrip", () => {
  it("is the offer while Beacon Plus is on sale", async () => {
    load.mockResolvedValue(settings(true, true, "2020-01-01"));
    expect(await loadHomeStrip()).toMatchObject({ variant: "after" });
  });

  it("is the free strip only while the Game Plan is free", async () => {
    load.mockResolvedValue(settings(true, false, "2020-01-01"));
    expect(await loadHomeStrip()).toBe("free");
    load.mockResolvedValue(settings(false, true, "2099-01-01"));
    expect(await loadHomeStrip()).toBe("free");
  });

  it("is nothing when the Game Plan is premium and cannot be offered, or the settings cannot be read", async () => {
    load.mockResolvedValue(settings(false, true, "2020-01-01"));
    expect(await loadHomeStrip()).toBeNull();
    load.mockResolvedValue(settings(true, true, "2020-01-01"));
    h.db.failNext("products", "select");
    expect(await loadHomeStrip()).toBeNull();
    load.mockRejectedValue(new Error("down"));
    expect(await loadHomeStrip()).toBeNull();
  });
});

describe("loadAdReader", () => {
  const seed = (tables: Parameters<typeof fakeDb>[0]) => {
    h.db = fakeDb(tables);
  };

  it("sells to a signed-out reader and to an account with nothing", async () => {
    expect(await loadAdReader()).toBe("sell");
    h.access = { signedIn: false, userId: null, isAdmin: false, isMember: false };
    expect(await loadAdReader()).toBe("sell");
  });

  it("sells nothing to an admin, a member or a reader who could not be checked", async () => {
    h.access = { userId: "u", isAdmin: true, isMember: false };
    expect(await loadAdReader()).toBe("member");
    h.access = { userId: "u", isAdmin: false, isMember: true };
    expect(await loadAdReader()).toBe("member");
    h.access = { userId: "u", isAdmin: false, isMember: false, checkFailed: true };
    expect(await loadAdReader()).toBeNull();
  });

  it("counts access not begun, a declined card and an open order", async () => {
    seed({
      membership_periods: [
        { id: "p", user_id: "u", plan: "season", starts_at: "2098-08-01T04:00:00Z", ends_at: "2099-02-01T05:00:00Z" },
      ],
    });
    expect(await loadAdReader()).toBe("member");
    seed({ membership_subscriptions: [{ id: "s", user_id: "u", status: "past_due" }] });
    expect(await loadAdReader()).toBe("member");
    seed({ orders: [{ id: "o", user_id: "u", payment_status: "unpaid", context: { kind: "membership" } }] });
    expect(await loadAdReader()).toBe("pending");
  });

  it("is null when a read fails", async () => {
    h.db.failNext("orders", "select");
    expect(await loadAdReader()).toBeNull();
  });
});

describe("equal board limits", () => {
  it("are not sold as a benefit", async () => {
    const equal = settings(true, true, "2027-02-01", true);
    equal.rankingBoards = { freeLimit: 25, memberLimit: 25 };
    load.mockResolvedValue(equal);
    expect(await loadBoardBenefit()).toBeNull();
    expect(await loadMembershipCost(AFTER)).not.toContain("ranking board");
  });
});

describe("the mock draft line in the ads", () => {
  const mock = (premium = true) => {
    const base = settings(true);
    return { ...base, features: { ...base.features, "mock-draft-boards": { premium } } };
  };

  it("is empty while mock drafts are off or the switch cannot be read", async () => {
    load.mockResolvedValue(mock());
    for (const off of [false, "fails"] as const) {
      h.mockDraft = off;
      expect(await loadMockBoards(BEFORE)).toBeNull();
      expect(await loadMockBoards(AFTER)).toBeNull();
      expect(await loadMockBoardCost(BEFORE)).toBeNull();
      expect(await loadHomeAd()).toMatchObject({ mockDraft: false, mockBoards: null });
    }
  });

  it("carries the paywall date from the settings while it is ahead", async () => {
    load.mockResolvedValue(mock());
    h.mockDraft = true;
    expect(await loadMockBoards(BEFORE)).toEqual({ from: "February 1, 2027" });
    expect(await loadMockBoards(AFTER)).toEqual({ from: null });
    expect(await loadMockBoardCost(BEFORE)).toContain("Mock drafts are free with an account. Until February 1, 2027,");
    expect(await loadHomeAd()).toMatchObject({ mockDraft: true });
  });

  it("is passed to the home offer on both sides of the paywall date", async () => {
    load.mockResolvedValue(mock());
    h.mockDraft = true;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(BEFORE);
      expect(await loadHomeAd()).toMatchObject({ mockBoards: { from: "February 1, 2027" } });
      vi.setSystemTime(AFTER);
      expect(await loadHomeAd()).toMatchObject({ mockBoards: { from: null } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sells nothing while its own switch is off", async () => {
    h.mockDraft = true;
    load.mockResolvedValue(mock(false));
    expect(await loadMockBoards(AFTER)).toBeNull();
    expect(await loadMockBoardCost(BEFORE)).toBeNull();
    expect(await loadHomeAd()).toMatchObject({ mockDraft: true, mockBoards: null });
  });

  it("follows the gate's own fallback when the settings cannot be read", async () => {
    h.mockDraft = true;
    const real = await vi.importActual<typeof import("./settings")>("./settings");
    const broken = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) }) };
    bustMemo("settings:membership");
    load.mockImplementation(() => real.loadMembershipSettings(broken as never));
    // No good copy: the defaults, with the paywall already started, as the lock beside the sentence uses.
    expect(await loadMockBoards()).toEqual({ from: null });
  });
});
