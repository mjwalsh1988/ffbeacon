/** A round that cannot be read is an error to the player, not a crash (audit 285). */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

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
  readVoter: async () => null,
  guestVotesUsed: async () => 0,
  guestVotesRemaining: () => 5,
}));
vi.mock("@/lib/would-you-rather/round", () => ({
  loadRound: async () => {
    throw new Error("down");
  },
  loadVotedTradeIds: async () => new Set(),
  markServed: vi.fn(),
  selectTradeId: async () => "t1",
}));
vi.mock("@/lib/would-you-rather/pool", () => ({
  countActivePool: async () => 100,
  growPool: vi.fn(),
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

describe("Would You Rather when the first round cannot be read", () => {
  it("hands the client the server error state", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const props = clientProps(await WouldYouRatherPage());
    expect(props).toMatchObject({ initialError: "server_error", initialRound: null });
  });
});
