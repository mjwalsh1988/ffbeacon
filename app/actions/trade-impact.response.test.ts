import { describe, expect, it, vi } from "vitest";

/** The response carries the evaluation without the server page's full report. */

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
  validateProposal: async () => ({ ok: true, validated: {} }),
  evaluateValidatedTrade: async () => ({
    ok: true,
    impact: { grade: { verdictLabel: "Fair" }, gradeReport: { view: {} }, warnings: [] },
  }),
}));

import { evaluateProposedTrade } from "./trade-impact";

describe("evaluateProposedTrade response", () => {
  it("omits the gradeReport key and keeps the rest in order", async () => {
    const response = await evaluateProposedTrade({
      sleeperLeagueId: "123",
      myRosterId: 1,
      theirRosterId: 2,
      incoming: [{ kind: "player", playerId: "00000000-0000-4000-8000-000000000001" }],
      outgoing: [],
    });
    expect(JSON.stringify(response)).toBe(
      '{"ok":true,"impact":{"grade":{"verdictLabel":"Fair"},"warnings":[]}}',
    );
  });
});
