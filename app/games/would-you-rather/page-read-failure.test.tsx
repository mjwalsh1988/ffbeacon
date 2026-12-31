/** A round that cannot be read is an error to the player, not a crash (audit 285). */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  voter: null as unknown,
  slot: true,
  limiterDown: false,
  pool: 100,
  growPool: vi.fn(),
  after: vi.fn(),
  selectTradeId: vi.fn(),
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: h.after,
}));
vi.mock("@/lib/would-you-rather/route-helpers", () => ({
  claimPageSlot: async (onFailure?: () => void) => {
    if (h.limiterDown) onFailure?.();
    return h.slot && !h.limiterDown;
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "ok" }),
}));
vi.mock("@/lib/page-og", () => ({ pageShareMetadata: () => ({}) }));
vi.mock("@/lib/would-you-rather/settings", () => ({
  loadWouldYouRatherSettings: async () => ({
    game_enabled: true,
    guest_play_enabled: true,
    guest_vote_limit: 5,
    discord: { enabled: false },
  }),
}));
vi.mock("@/lib/would-you-rather/identity", () => ({
  readVoter: async () => h.voter,
  votedTradeKeys: () => ({ userId: null, guestId: null }),
  guestVotesUsed: async () => 0,
  guestVotesRemaining: () => 5,
}));
vi.mock("@/lib/would-you-rather/round", () => ({
  loadRound: async () => {
    throw new Error("down");
  },
  loadVotedTradeIds: async () => new Set(),
  markServed: vi.fn(),
  selectTradeId: h.selectTradeId,
}));
vi.mock("@/lib/would-you-rather/pool", () => ({
  countActivePool: async () => h.pool,
  growPool: h.growPool,
  POOL_LOW_WATER_MARK: 10,
}));
vi.mock("@/lib/would-you-rather/vote-total", () => ({ loadVoteTotal: async () => 0 }));
vi.mock("@/lib/decision-values-names", () => ({ loadDecisionValuesNames: async () => ({}) }));
vi.mock("./would-you-rather-client", () => ({ WouldYouRatherClient: () => null }));

import WouldYouRatherPage from "./page";
import { WouldYouRatherClient } from "./would-you-rather-client";

function clientProps(node: ReactNode): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = clientProps(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as ReactElement<Record<string, unknown>>;
  if (element.type === WouldYouRatherClient) return element.props;
  for (const value of Object.values(element.props)) {
    const found = clientProps(value as ReactNode);
    if (found) return found;
  }
  return null;
}

beforeEach(() => {
  Object.assign(h, { voter: null, slot: true, limiterDown: false, pool: 100 });
  h.growPool.mockReset();
  h.after.mockReset();
  h.selectTradeId.mockReset().mockResolvedValue("t1");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the work one page load may do", () => {
  it("draws nothing over the page limit, and leaves the client a button", async () => {
    h.slot = false;
    h.pool = 3;
    const props = clientProps(await WouldYouRatherPage());
    expect(props).toMatchObject({ initialError: "rate_limited", initialRound: null });
    expect(h.selectTradeId).not.toHaveBeenCalled();
    expect(h.growPool).not.toHaveBeenCalled();
  });

  it("does not call a reader too quick when the limiter itself failed", async () => {
    h.limiterDown = true;
    const props = clientProps(await WouldYouRatherPage());
    expect(props).toMatchObject({ initialError: "server_error", initialRound: null });
    expect(h.selectTradeId).not.toHaveBeenCalled();
  });

  it("tops a thin pool up after the response", async () => {
    h.pool = 3;
    await WouldYouRatherPage();
    expect(h.growPool).not.toHaveBeenCalled();
    expect(h.after).toHaveBeenCalledTimes(1);
    await h.after.mock.calls[0][0]();
    expect(h.growPool).toHaveBeenCalledTimes(1);
  });

  it("tops an empty pool up first, so a fresh install has a trade", async () => {
    h.pool = 0;
    await WouldYouRatherPage();
    expect(h.growPool).toHaveBeenCalledTimes(1);
    expect(h.after).not.toHaveBeenCalled();
  });

  it("never plays an unchecked reader as a guest", async () => {
    h.voter = "unchecked";
    const props = clientProps(await WouldYouRatherPage());
    expect(props).toMatchObject({ initialError: "session_unchecked", isAuthenticated: true, initialGuestVotesRemaining: null });
    expect(h.selectTradeId).not.toHaveBeenCalled();
  });
});

describe("Would You Rather when the first round cannot be read", () => {
  it("hands the client the server error state", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const props = clientProps(await WouldYouRatherPage());
    expect(props).toMatchObject({ initialError: "server_error", initialRound: null });
  });
});
