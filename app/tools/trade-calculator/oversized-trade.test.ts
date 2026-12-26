/**
 * An oversized trade sent to each public trade action, with the real parser and
 * schemas: refused as unreadable, no item read and no rate limit slot used.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ claim: vi.fn(async () => true) }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: m.claim }));

import { evaluateProposedTrade } from "@/app/actions/trade-impact";
import { TRADE_SIDE_CEILING } from "@/lib/signal-check/side-ceiling";
import { UNREADABLE_TRADE_MESSAGE } from "@/lib/signal-check/run-manual";
import { runSignalCheck } from "./actions";
import { runLeagueSignalCheck, type LeagueSignalCheckInput } from "./league-actions";

/** One item too many, and reading the first one fails the test. */
function oversized() {
  const side = new Array(TRADE_SIDE_CEILING + 1).fill(0);
  Object.defineProperty(side, 0, {
    get() {
      throw new Error("an item of an oversized list was read");
    },
  });
  return side;
}

const LEAGUE = { sleeperLeagueId: "1", myRosterId: 1, theirRosterId: 2 };

beforeEach(() => {
  m.claim.mockClear();
});

describe("oversized trades", () => {
  it("runSignalCheck answers unreadable and claims nothing", async () => {
    const res = await runSignalCheck(
      { formatSlug: "dynasty-ppr-sflex", sides: { a: oversized(), b: [] } },
      { save: true, makePublic: true },
    );
    expect(res).toEqual({ ok: false, error: UNREADABLE_TRADE_MESSAGE });
    expect(m.claim).not.toHaveBeenCalled();
  });

  it.each(["outgoing", "incoming"])("runLeagueSignalCheck refuses a long %s", async (key) => {
    const raw = { ...LEAGUE, outgoing: [], incoming: [], [key]: oversized() };
    const res = await runLeagueSignalCheck(raw as unknown as LeagueSignalCheckInput);
    expect(res).toEqual({ ok: false, error: UNREADABLE_TRADE_MESSAGE });
    expect(m.claim).not.toHaveBeenCalled();
  });

  it.each(["outgoing", "incoming"])("evaluateProposedTrade refuses a long %s", async (key) => {
    const res = await evaluateProposedTrade({
      ...LEAGUE,
      outgoing: [],
      incoming: [],
      [key]: oversized(),
    });
    expect(res).toEqual({
      ok: false,
      error: "That trade could not be read. Rebuild it and try again.",
    });
    expect(m.claim).not.toHaveBeenCalled();
  });
});
