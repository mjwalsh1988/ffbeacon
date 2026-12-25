import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getNflState = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sleeper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sleeper")>()),
  getNflState,
}));

import { currentNflSeason } from "@/lib/sleeper";
import { resolveFromWeek } from "./pulse-service";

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
