import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignalCheckError } from "@/lib/signal-check/errors";

const run = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ enabled: true, rulesFail: false, format: {} as unknown }));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/signal-check/settings", () => ({
  loadSignalCheckSettings: async () => ({ enabled: state.enabled, maxAssetsPerSide: 2 }),
  loadActiveRuleset: async () => {
    if (state.rulesFail) throw new Error("down");
    return { rules: [], version: 1 };
  },
}));
vi.mock("@/lib/signal-check/format", () => ({ resolveFormat: async () => state.format }));
vi.mock("@/lib/signal-check/values", () => ({ buildValueResolver: async () => ({ poolMax: 9 }) }));
vi.mock("@/lib/signal-check/pipeline", async (original) => ({
  ...(await original<object>()),
  runPipeline: run,
}));
vi.mock("@/lib/signal-check/builder-view", () => ({ toBuilderView: () => ({ sides: [] }) }));

import { analyzeLeagueTrade } from "./analyze-league-trade";

const INPUT = { formatSlug: "x", sides: { a: [], b: [] } };

beforeEach(() => {
  run.mockReset();
  state.enabled = true;
  state.rulesFail = false;
  state.format = {};
});

describe("analyzeLeagueTrade", () => {
  it("sends the pipeline the same format flag the league grade sends, and saves nothing", async () => {
    expect(await analyzeLeagueTrade(INPUT)).toEqual({
      ok: true,
      view: { sides: [] },
      shareId: null,
      shareUrl: null,
    });
    expect(run.mock.calls[0][0]).toMatchObject({ formatAutoDetected: true, poolMax: 9 });
  });

  it("says so when Signal Check is off or the format is gone", async () => {
    state.enabled = false;
    expect(await analyzeLeagueTrade(INPUT)).toMatchObject({
      error: "Signal Check is currently unavailable.",
    });
    state.enabled = true;
    state.format = null;
    expect(await analyzeLeagueTrade(INPUT)).toMatchObject({
      error: "That format is not supported by FF Beacon Values.",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("grades nothing when the rules cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.rulesFail = true;
    expect(await analyzeLeagueTrade(INPUT)).toMatchObject({
      error: "Something went wrong analyzing that trade. Please try again.",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a side over the admin's limit", async () => {
    const asset = { kind: "player" as const, playerId: "p" };
    const long = { formatSlug: "x", sides: { a: [asset, asset, asset], b: [asset] } };
    expect(await analyzeLeagueTrade(long)).toEqual({
      ok: false,
      error: "Each side is limited to 2 assets.",
    });
  });

  it("passes a guardrail's own message through", async () => {
    run.mockImplementation(() => {
      throw new SignalCheckError("invalid_input", "No value for that player.");
    });
    expect(await analyzeLeagueTrade(INPUT)).toEqual({ ok: false, error: "No value for that player." });
  });
});
