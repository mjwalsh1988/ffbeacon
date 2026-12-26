import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { analysisInputSchema } from "@/lib/signal-check/rules/schema";
import { parseManualTradeInput } from "@/lib/signal-check/run-manual";
import { TRADE_SIDE_CEILING } from "@/lib/signal-check/side-ceiling";
import { DEFAULT_SETTINGS } from "@/lib/signal-check/settings";

const PLAYER = { kind: "player", playerId: "00000000-0000-4000-8000-000000000001" };

function trade(a: unknown[], b: unknown[]) {
  return { formatSlug: "dynasty-ppr-sflex", sides: { a, b } };
}

const list = (length: number) => Array.from({ length }, () => PLAYER);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseManualTradeInput side ceiling", () => {
  it("reads a side at the ceiling", () => {
    const input = trade(list(TRADE_SIDE_CEILING), list(1));
    expect(parseManualTradeInput(input)?.sides.a).toHaveLength(TRADE_SIDE_CEILING);
  });

  it.each(["a", "b"] as const)("refuses an oversized side %s before the schema runs", (side) => {
    const schema = vi.spyOn(analysisInputSchema, "safeParse");
    const long = list(TRADE_SIDE_CEILING + 1);
    const input = side === "a" ? trade(long, []) : trade([], long);
    expect(parseManualTradeInput(input)).toBeNull();
    expect(schema).not.toHaveBeenCalled();
  });

  it("refuses a long list of junk without checking its items", () => {
    const schema = vi.spyOn(analysisInputSchema, "safeParse");
    expect(parseManualTradeInput(trade(new Array(100_000).fill(0), []))).toBeNull();
    expect(schema).not.toHaveBeenCalled();
  });

  it("still refuses other unreadable input", () => {
    for (const raw of [null, "nope", {}, { sides: null }, { sides: { a: "x", b: [] } }]) {
      expect(parseManualTradeInput(raw)).toBeNull();
    }
  });

  it("leaves the shared schema without a maximum", () => {
    const input = trade(list(TRADE_SIDE_CEILING + 1), []);
    expect(analysisInputSchema.safeParse(input).success).toBe(true);
  });

  it("is far above the default trade limit", () => {
    expect(TRADE_SIDE_CEILING).toBeGreaterThan(DEFAULT_SETTINGS.maxAssetsPerSide * 10);
  });
});
