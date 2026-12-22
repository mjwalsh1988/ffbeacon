import { beforeEach, describe, expect, it, vi } from "vitest";

const claimRateLimitSlot = vi.fn();

vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: (...args: unknown[]) => claimRateLimitSlot(...args),
}));

import {
  claimTradeEntrySlot,
  claimTradeEvaluationSlot,
  claimTradeSuggestionSlot,
} from "./rate-limit";

beforeEach(() => {
  claimRateLimitSlot.mockReset();
});

describe("trade impact rate limit buckets", () => {
  it.each([
    ["entry", claimTradeEntrySlot, "trade-impact-entry", 60],
    ["evaluation", claimTradeEvaluationSlot, "trade-impact-evaluate", 10],
    ["suggestion", claimTradeSuggestionSlot, "trade-impact-suggest", 12],
  ])("claims the %s bucket per 60 seconds", async (_, claim, bucket, max) => {
    claimRateLimitSlot.mockResolvedValue(false);
    await expect(claim()).resolves.toBe(false);
    expect(claimRateLimitSlot).toHaveBeenCalledWith({ bucket, max, windowSeconds: 60 });
  });
});
