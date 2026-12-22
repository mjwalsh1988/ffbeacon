import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ leagues: vi.fn(), admin: vi.fn() }));

vi.mock("@/lib/sleeper", () => ({ getSleeperLeaguesOrNull: h.leagues }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: h.admin }));

import { listMemberLeagues } from "./list-member-leagues";

const params = {
  sleeperUserId: "9",
  season: "2026",
  stored: {
    withBudget: false,
    leaguesLabel: "leagues",
    rostersLabel: "rosters",
    readFailedLog: "failed:",
  },
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("listMemberLeagues", () => {
  it("says a request Sleeper did not answer failed, and reads nothing", async () => {
    h.leagues.mockResolvedValue(null);
    const result = await listMemberLeagues(params);
    expect(result.failed).toBe(true);
    expect(result.leagues).toEqual([]);
    expect(h.admin).not.toHaveBeenCalled();
  });

  it("keeps an account with no leagues apart from a failure", async () => {
    h.leagues.mockResolvedValue([]);
    const result = await listMemberLeagues(params);
    expect(result.failed).toBe(false);
    expect(result.leagues).toEqual([]);
    expect(h.leagues).toHaveBeenCalledWith("9", "2026");
    expect(h.admin).not.toHaveBeenCalled();
  });
});
