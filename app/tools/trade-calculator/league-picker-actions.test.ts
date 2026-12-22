import { beforeEach, describe, expect, it, vi } from "vitest";
import { findCalculatorLeagues, syncCalculatorLeague } from "./league-picker-actions";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { getSleeperLeaguesOrNull, getSleeperUser } from "@/lib/sleeper";
import { listMemberLeagues } from "@/lib/sleeper-leagues/list-member-leagues";
import { syncMemberLeague } from "@/lib/sleeper-leagues/sync-member-league";

vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: vi.fn() }));
vi.mock("@/lib/sleeper", () => ({
  getSleeperUser: vi.fn(),
  getSleeperLeaguesOrNull: vi.fn(),
}));
vi.mock("@/lib/sleeper-leagues/list-member-leagues", () => ({ listMemberLeagues: vi.fn() }));
vi.mock("@/lib/sleeper-leagues/sync-member-league", () => ({ syncMemberLeague: vi.fn() }));
vi.mock("@/lib/league-category", () => ({ categorizeLeague: () => "redraft" }));

const league = (id: string, name: string) => ({
  league_id: id,
  name,
  season: "2026",
  avatar: null,
  total_rosters: 12,
});
const list = (leagues: unknown[]) => ({ leagues, storedFor: () => null }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(claimRateLimitSlot).mockResolvedValue(true);
  vi.mocked(getSleeperUser).mockResolvedValue({ user_id: "9" } as never);
});

describe("findCalculatorLeagues", () => {
  it("claims nothing for a bad username", async () => {
    for (const username of ["", "a b", "a..b"]) {
      expect(await findCalculatorLeagues({ username })).toMatchObject({ reason: "invalid-input" });
    }
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
    expect(getSleeperUser).not.toHaveBeenCalled();
  });

  it("does no lookup when the slot is refused", async () => {
    vi.mocked(claimRateLimitSlot).mockResolvedValue(false);
    expect(await findCalculatorLeagues({ username: "fan" })).toEqual({
      ok: false,
      error: "That is a lot of lookups in one minute. Give it a moment.",
      reason: "rate-limited",
    });
    expect(getSleeperUser).not.toHaveBeenCalled();
    expect(listMemberLeagues).not.toHaveBeenCalled();
  });

  it("claims before the lookup, then returns the leagues by name", async () => {
    vi.mocked(listMemberLeagues).mockResolvedValue(list([league("2", "Zed"), league("1", "Alpha")]));
    const result = await findCalculatorLeagues({ username: " fan " });
    expect(claimRateLimitSlot).toHaveBeenCalledWith({
      bucket: "trade_calculator_connect",
      max: 10,
      windowSeconds: 60,
    });
    expect(vi.mocked(claimRateLimitSlot).mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(getSleeperUser).mock.invocationCallOrder[0]!,
    );
    expect(result).toMatchObject({ ok: true, sleeperUserId: "9", username: "fan" });
    expect(result.ok && result.leagues.map((l) => l.name)).toEqual(["Alpha", "Zed"]);
    expect(getSleeperLeaguesOrNull).not.toHaveBeenCalled();
  });

  // Sleeper's 2026 season is still the current one in January 2027.
  it("asks for last year's season in January", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    try {
      vi.mocked(listMemberLeagues).mockResolvedValue(list([league("1", "Alpha")]));
      await findCalculatorLeagues({ username: "fan" });
      expect(listMemberLeagues).toHaveBeenCalledWith({ sleeperUserId: "9", season: "2026" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("names an unknown user", async () => {
    vi.mocked(getSleeperUser).mockResolvedValue(null);
    expect(await findCalculatorLeagues({ username: "fan" })).toMatchObject({
      error:
        "We could not find a Sleeper user called fan. Check the spelling, or try again in a moment if Sleeper is slow.",
    });
  });

  it("uses the leagues the confirming request returns", async () => {
    vi.mocked(listMemberLeagues).mockResolvedValue(list([]));
    vi.mocked(getSleeperLeaguesOrNull).mockResolvedValue([league("1", "Alpha")] as never);
    const result = await findCalculatorLeagues({ username: "fan" });
    expect(result.ok && result.leagues.map((l) => l.name)).toEqual(["Alpha"]);
  });

  it("keeps an empty list apart from a failed request", async () => {
    vi.mocked(listMemberLeagues).mockResolvedValue(list([]));
    vi.mocked(getSleeperLeaguesOrNull).mockResolvedValue([]);
    expect(await findCalculatorLeagues({ username: "fan" })).toMatchObject({ reason: "no-leagues" });
    vi.mocked(getSleeperLeaguesOrNull).mockResolvedValue(null);
    expect(await findCalculatorLeagues({ username: "fan" })).toMatchObject({
      reason: "lookup-failed",
    });
  });
});

describe("syncCalculatorLeague", () => {
  const input = { sleeperLeagueId: "1", sleeperUserId: "9" };

  it("passes the ids to the shared sync and reports a league with rosters", async () => {
    vi.mocked(syncMemberLeague).mockResolvedValue({
      ok: true,
      standing: { rosterCount: 12, mine: null, metadata: undefined },
    });
    expect(await syncCalculatorLeague(input)).toEqual({ ok: true });
    expect(syncMemberLeague).toHaveBeenCalledWith(input, expect.objectContaining({ withBudget: false }));
  });

  it("refuses a league with no rosters and passes a sync error through", async () => {
    vi.mocked(syncMemberLeague).mockResolvedValueOnce({
      ok: true,
      standing: { rosterCount: 0, mine: null, metadata: undefined },
    });
    expect(await syncCalculatorLeague(input)).toMatchObject({ ok: false });
    vi.mocked(syncMemberLeague).mockResolvedValueOnce({ ok: false, error: "Wait." });
    expect(await syncCalculatorLeague(input)).toEqual({ ok: false, error: "Wait." });
  });
});
