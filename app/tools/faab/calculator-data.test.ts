import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}), createAdminClient: () => ({}) }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveHandleGate: async (_client: unknown, _name: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return { kind: "member-unsaved" };
  },
  resolveSleeperViewer: async () => null,
}));
vi.mock("@/lib/faab/settings", async () => {
  const { DEFAULT_FAAB_SETTINGS } = await import("@/lib/faab/default-settings");
  return { loadFaabSettings: async () => DEFAULT_FAAB_SETTINGS };
});
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "none" }),
  resolveSourceSlug: async () => ({ slug: null }),
}));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<object>()),
  getActiveFormats: async () => [],
  getAvailableSources: async () => [],
}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("./market-stats", () => ({ loadMarketFacts: async () => null }));
vi.mock("@/lib/faab/player-list", () => ({ loadFaabPlayerListCached: async () => [] }));
vi.mock("@/lib/faab/manual-defenders", () => ({ loadManualDefendersCached: async () => [] }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));

import { loadFaabCalculatorData } from "./calculator-data";

describe("the FAAB calculator's reader", () => {
  it("is marked when the saved account could not be read, and only then", async () => {
    expect((await loadFaabCalculatorData({})).handleGate).toEqual({ kind: "member-unsaved" });
    m.fails = true;
    expect((await loadFaabCalculatorData({})).handleGate).toEqual({ kind: "member-unsaved", readFailed: true });
  });
});
