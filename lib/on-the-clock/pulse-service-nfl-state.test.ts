import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getNflState = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sleeper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sleeper")>()),
  getNflState,
}));

import { currentNflSeason } from "@/lib/sleeper";
import { NflWeekUnknownError } from "./nfl-week-unknown-error";
import { getDraftPulseWithVintage, resolveFromWeek } from "./pulse-service";

vi.mock("./cache", () => ({
  readDraftCache: async () => ({ draft: { season: String(currentNflSeason()), playoffWeekStart: 15 } }),
}));

describe("an unknown NFL week", () => {
  it("is not reported as a draft that was never synced", async () => {
    getNflState.mockResolvedValueOnce(null);
    const admin = {} as Parameters<typeof getDraftPulseWithVintage>[0];
    await expect(
      getDraftPulseWithVintage(admin, "123456", { includePreDraftRoster: false }),
    ).rejects.toBeInstanceOf(NflWeekUnknownError);
    getNflState.mockReset();
  });
});

describe("the memoized NFL state", () => {
  it("does not cache a failed request, and does cache an answer", async () => {
    const season = Number(currentNflSeason());
    getNflState.mockResolvedValueOnce(null);
    getNflState.mockResolvedValue({ season: String(season), season_type: "regular", week: 3 });
    await resolveFromWeek(season, 15);
    await resolveFromWeek(season, 15);
    await resolveFromWeek(season, 15);
    expect(getNflState).toHaveBeenCalledTimes(2);
  });
});
