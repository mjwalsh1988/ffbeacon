import { beforeEach, describe, expect, it, vi } from "vitest";

/** The order of the gates in evaluateProposedTrade, as it stands. */

const calls: string[] = [];
const state = { reader: "u1" as string | null, entry: true, evaluation: true, valid: true };

vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/league-reader", () => ({
  leagueReaderId: async () => {
    calls.push("sign-in");
    return state.reader;
  },
}));
vi.mock("@/lib/trade-impact/rate-limit", () => ({
  claimTradeEntrySlot: async () => {
    calls.push("entry");
    return state.entry;
  },
  claimTradeEvaluationSlot: async (...args: unknown[]) => {
    // One budget per member: the claim takes nothing that could pick a second one.
    calls.push(args.length === 0 ? "evaluation-slot" : "another-slot");
    return state.evaluation;
  },
}));
vi.mock("@/lib/trade-impact/evaluate", () => ({
  validateProposal: async () => {
    calls.push("validate");
    return state.valid ? { ok: true, validated: {} } : { ok: false, error: "not on that roster" };
  },
  evaluateValidatedTrade: async () => {
    calls.push("evaluate");
    return { ok: true, impact: "impact" };
  },
}));

import { evaluateProposedTrade } from "./trade-impact";

const INPUT = {
  sleeperLeagueId: "123",
  myRosterId: 1,
  theirRosterId: 2,
  incoming: [{ kind: "player", playerId: "00000000-0000-4000-8000-000000000001" }],
  outgoing: [],
};

beforeEach(() => {
  calls.length = 0;
  Object.assign(state, { reader: "u1", entry: true, evaluation: true, valid: true });
});

describe("evaluateProposedTrade gate order", () => {
  it("runs sign-in, entry claim, validation, evaluation claim, then the evaluation", async () => {
    await expect(evaluateProposedTrade(INPUT)).resolves.toEqual({ ok: true, impact: "impact" });
    expect(calls).toEqual(["sign-in", "entry", "validate", "evaluation-slot", "evaluate"]);
  });

  it("refuses a malformed payload before checking sign-in", async () => {
    await expect(evaluateProposedTrade({ ...INPUT, sleeperLeagueId: "a,b" })).resolves.toEqual({
      ok: false,
      error: "That trade could not be read. Rebuild it and try again.",
    });
    expect(calls).toEqual([]);
  });

  it("claims nothing for a signed-out reader", async () => {
    state.reader = null;
    await expect(evaluateProposedTrade(INPUT)).resolves.toEqual({
      ok: false,
      error: "Sign in to evaluate a trade in this league.",
    });
    expect(calls).toEqual(["sign-in"]);
  });

  it.each([
    [{ theirRosterId: 1 }, "A trade needs two different teams."],
    [{ incoming: [] }, "Add at least one player or pick to evaluate a trade."],
  ])("claims nothing for %o", async (change, error) => {
    await expect(evaluateProposedTrade({ ...INPUT, ...change })).resolves.toEqual({
      ok: false,
      error,
    });
    expect(calls).toEqual(["sign-in"]);
  });

  it("reads nothing when the entry claim is refused", async () => {
    state.entry = false;
    await expect(evaluateProposedTrade(INPUT)).resolves.toEqual({
      ok: false,
      error: "That is a lot of requests in one minute. Give it a moment.",
      retryable: true,
    });
    expect(calls).toEqual(["sign-in", "entry"]);
  });

  it("never claims the evaluation slot for a proposal that fails validation", async () => {
    state.valid = false;
    await expect(evaluateProposedTrade(INPUT)).resolves.toEqual({
      ok: false,
      error: "not on that roster",
    });
    expect(calls).toEqual(["sign-in", "entry", "validate"]);
  });

  it("does not evaluate when the evaluation claim is refused", async () => {
    state.evaluation = false;
    await expect(evaluateProposedTrade(INPUT)).resolves.toEqual({
      ok: false,
      error: "You have run a lot of evaluations in the last minute. Give it a moment and try again.",
      retryable: true,
    });
    expect(calls).toEqual(["sign-in", "entry", "validate", "evaluation-slot"]);
  });
});
