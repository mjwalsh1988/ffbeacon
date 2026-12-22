import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Owner rule 2026-12-21: the trade evaluator prices on FF Beacon values
 * whatever `source` the browser posts.
 */

const validateProposal = vi.fn();

vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderId: async () => "u1" }));
vi.mock("@/lib/trade-impact/rate-limit", () => ({
  claimTradeEntrySlot: async () => true,
  claimTradeEvaluationSlot: async () => true,
}));
vi.mock("@/lib/trade-impact/evaluate", () => ({
  validateProposal: (...args: unknown[]) => validateProposal(...args),
  evaluateValidatedTrade: vi.fn(),
}));

import { evaluateProposedTrade } from "./trade-impact";

beforeEach(() => {
  validateProposal.mockReset();
  validateProposal.mockResolvedValue({ ok: false, error: "stop here" });
});

describe("evaluateProposedTrade", () => {
  it("validates on ffbeacon when the request names another source", async () => {
    await evaluateProposedTrade({
      sleeperLeagueId: "123",
      myRosterId: 1,
      theirRosterId: 2,
      incoming: [{ kind: "player", playerId: "00000000-0000-4000-8000-000000000001" }],
      outgoing: [],
      source: "fantasycalc",
    });
    expect(validateProposal).toHaveBeenCalledTimes(1);
    expect(validateProposal.mock.calls[0][2]).toMatchObject({ sourceSlug: "ffbeacon" });
  });
});
