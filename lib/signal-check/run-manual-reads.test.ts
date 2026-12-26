/**
 * What a run does before it reads any value: it refuses a side over the admin's
 * limit (audit 242) and grades nothing when a read fails (audit 285).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  settings: vi.fn(),
  ruleset: vi.fn(),
  format: vi.fn(),
  values: vi.fn(),
  insert: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ insert: m.insert }) }),
}));
vi.mock("@/lib/signal-check/settings", () => ({
  loadSignalCheckSettings: m.settings,
  loadActiveRuleset: m.ruleset,
}));
vi.mock("@/lib/signal-check/format", () => ({ resolveFormat: m.format }));
vi.mock("@/lib/signal-check/values", () => ({ buildValueResolver: m.values }));

import { analyzeManualTrade } from "./run-manual";

const PLAYER = { kind: "player" as const, playerId: "00000000-0000-4000-8000-000000000001" };
const trade = (count: number) => ({
  formatSlug: "f",
  sides: { a: Array.from({ length: count }, () => PLAYER), b: [PLAYER] },
});
const SAVE = { userId: null, isPublic: true };
const UNREAD = {
  ok: false,
  error: "Something went wrong analyzing that trade. Please try again.",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.settings.mockResolvedValue({ enabled: true, maxAssetsPerSide: 3, shareLinksEnabled: true });
  m.format.mockResolvedValue({ slug: "f" });
  m.values.mockResolvedValue({});
});

describe("analyzeManualTrade before the values", () => {
  it("refuses a side over the limit without looking anything up", async () => {
    expect(await analyzeManualTrade(trade(4), null)).toEqual({
      ok: false,
      error: "Each side is limited to 3 assets.",
    });
    expect(m.format).not.toHaveBeenCalled();
    expect(m.values).not.toHaveBeenCalled();
  });

  it.each(["settings", "format", "ruleset"] as const)(
    "grades and saves nothing when the %s read fails",
    async (read) => {
      m[read].mockRejectedValue(new Error("down"));
      expect(await analyzeManualTrade(trade(1), SAVE)).toEqual(UNREAD);
      expect(m.insert).not.toHaveBeenCalled();
    },
  );

  it("asks each loader to throw on a failed read", async () => {
    m.ruleset.mockRejectedValue(new Error("down"));
    await analyzeManualTrade(trade(1), null);
    const strict = { throwOnReadError: true };
    expect(m.settings).toHaveBeenCalledWith(expect.anything(), strict);
    expect(m.format).toHaveBeenCalledWith(expect.anything(), "f", strict);
    expect(m.ruleset).toHaveBeenCalledWith(expect.anything(), strict);
  });
});
