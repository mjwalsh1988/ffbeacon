import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";

const load = vi.fn();
vi.mock("./settings", () => ({ loadMembershipSettings: () => load() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));

import { loadAdWindow } from "./ad-state";

const settings = (sales: boolean, premium = true) => ({
  ...structuredClone(DEFAULT_MEMBERSHIP_SETTINGS),
  sales: { enabled: sales },
  programStartsOn: "2027-02-01",
  features: { "game-plan": { premium } },
});
const BEFORE = new Date("2027-01-15T12:00:00Z");
const AFTER = new Date("2027-02-02T12:00:00Z");

describe("loadAdWindow", () => {
  beforeEach(() => {
    load.mockReset();
  });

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
