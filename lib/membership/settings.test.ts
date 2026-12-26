/**
 * A server that has never read the settings. In its own file, because the last
 * good value is kept for as long as the module lives.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_MEMBERSHIP_SETTINGS as defaults } from "./default-settings";
import { loadGamePlanPaywall } from "./game-plan-gate";
import { lastGoodMembershipSettings, loadMembershipSettings, MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { fakeDb } from "./test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./test-db").fakeDb>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => h.db.client }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T17:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.db = fakeDb();
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a failed settings read", () => {
  it("closes the paywall when nothing was read before, then keeps the last good value", async () => {
    h.db.failNext("membership_settings", "select");
    expect(await loadMembershipSettings(h.db.client)).toEqual({
      ...defaults,
      programStartsOn: "2026-12-23",
    });
    // The closed defaults are handed out, never kept as a row that was read.
    expect(lastGoodMembershipSettings()).toBeNull();
    h.db.failNext("membership_settings", "select");
    expect((await loadGamePlanPaywall()).premium).toBe(true);

    // A missing row is a good read of the defaults, which start in February.
    expect((await loadGamePlanPaywall()).premium).toBe(false);
    bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
    h.db.failNext("membership_settings", "select");
    expect((await loadGamePlanPaywall()).premium).toBe(false);
    expect(lastGoodMembershipSettings()).toEqual(defaults);
  });
});
