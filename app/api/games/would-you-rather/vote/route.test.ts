import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ existing: vi.fn(), cast: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: async () => ({ state: "guest" }) }));
vi.mock("@/lib/would-you-rather/settings", () => ({
  loadWouldYouRatherSettings: async () => ({
    game_enabled: true,
    guest_play_enabled: true,
    guest_vote_limit: 3,
    reveal: { show_community_results: true },
  }),
}));
vi.mock("@/lib/would-you-rather/round", () => ({
  loadRound: async () => ({ pool: {} }),
  reloadPool: async () => null,
  buildReview: async () => ({ yourSide: "a" }),
  minimalReview: vi.fn(),
}));
vi.mock("@/lib/would-you-rather/vote", () => ({ readExistingVote: h.existing, castGuestVote: h.cast, castVote: vi.fn() }));
vi.mock("@/lib/would-you-rather/identity", () => ({
  resolveVoter: async () => ({ voter: { kind: "guest", userId: null, guestId: "g" }, mintedGuestId: null }),
  resolveActorKey: async () => null,
  guestVotesUsed: async () => 3,
  guestVotesRemaining: (limit: number, used: number) => Math.max(0, limit - used),
  WYR_GUEST_COOKIE: "g",
  WYR_GUEST_COOKIE_OPTIONS: {},
}));
vi.mock("@/lib/would-you-rather/route-helpers", async () => {
  const { NextResponse } = await import("next/server");
  return {
    claimVoteSlot: async () => true,
    errorStatus: () => 403,
    privateJson: (body: unknown, status: number) => NextResponse.json(body, { status }),
    requireFfBeaconHeader: () => true,
  };
});

import { POST } from "./route";

const request = () =>
  new Request("http://x/vote", {
    method: "POST",
    body: JSON.stringify({ tradeId: "11111111-1111-4111-8111-111111111111", side: "a" }),
  });

describe("vote route at the guest limit", () => {
  beforeEach(() => {
    h.existing.mockReset();
    h.cast.mockReset().mockResolvedValue({ ok: true, side: "a", alreadyVoted: true, used: 3 });
  });

  it("reveals a vote already saved", async () => {
    h.existing.mockResolvedValue("a");
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, guestVotesRemaining: 0 });
  });

  it("does not show the sign-in wall when the existing vote cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.existing.mockRejectedValue(new Error("existing vote read failed"));
    const res = await POST(request());
    expect(await res.json()).toMatchObject({ ok: false, error: "server_error" });
  });

  it("still refuses a new trade", async () => {
    h.existing.mockResolvedValue(null);
    const res = await POST(request());
    expect(await res.json()).toMatchObject({ ok: false, error: "guest_limit_reached" });
    expect(h.cast).not.toHaveBeenCalled();
  });
});
