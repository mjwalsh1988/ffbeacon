import { describe, expect, it, vi, beforeEach } from "vitest";

/** What the cached callbacks returned, which is what the real cache stores. */
const stored: unknown[] = [];

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>) => async () => {
    const value = await fn();
    stored.push(value);
    return value;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createCachedReadClient: () => ({}) }));
vi.mock("@/lib/player-profile/defender", () => ({ loadDefenderProfile: vi.fn() }));

import { loadDefenderProfileCached } from "./player-profile-cache";
import { loadDefenderProfile, type DefenderProfileData } from "@/lib/player-profile/defender";

const player = { id: "P1", team: "DET" };

beforeEach(() => {
  vi.clearAllMocks();
  stored.length = 0;
});

describe("loadDefenderProfileCached", () => {
  it("serves a result built on a failed snap count check without storing it", async () => {
    const data = { season: 2025, snapCountsUnavailable: true } as DefenderProfileData;
    vi.mocked(loadDefenderProfile).mockResolvedValue(data);

    await expect(loadDefenderProfileCached(player, 2025, "src")).resolves.toBe(data);
    expect(stored).toEqual([]);
  });

  it("does not store a result built on a failed team slate read", async () => {
    const data = { season: 2025, slateUnavailable: true } as DefenderProfileData;
    vi.mocked(loadDefenderProfile).mockResolvedValue(data);

    await expect(loadDefenderProfileCached(player, 2025, "src")).resolves.toBe(data);
    expect(stored).toEqual([]);
  });

  it("lets any other error reach the caller", async () => {
    vi.mocked(loadDefenderProfile).mockRejectedValue(new Error("boom"));

    await expect(loadDefenderProfileCached(player, 2025, "src")).rejects.toThrow("boom");
    expect(stored).toEqual([]);
  });
});
