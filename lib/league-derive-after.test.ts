import { beforeEach, describe, expect, it, vi } from "vitest";

const jobs: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({ after: (job: () => Promise<void>) => jobs.push(job) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => "admin" }));
vi.mock("@/lib/league-pulse", () => ({ pulseLeagueDerived: vi.fn() }));

import { pulseLeagueDerived } from "@/lib/league-pulse";
import { deriveLeagueAfterResponse } from "./league-derive-after";

beforeEach(() => {
  jobs.length = 0;
  vi.clearAllMocks();
});

describe("deriveLeagueAfterResponse", () => {
  it("runs the derived pass after the response, without Positional WAR", async () => {
    deriveLeagueAfterResponse("row");
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
    await jobs[0]();
    expect(pulseLeagueDerived).toHaveBeenCalledWith("admin", "row", {
      resynced: true,
      includePositionalWar: false,
    });
  });

  it("logs a failed pass instead of throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(pulseLeagueDerived).mockRejectedValueOnce(new Error("boom"));
    deriveLeagueAfterResponse("row");
    await expect(jobs[0]()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
