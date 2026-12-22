import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveLiveWeek } from "./live-week";

const m = vi.hoisted(() => ({ kickoffs: vi.fn(), state: vi.fn() }));

vi.mock("@/lib/sleeper", () => ({ getNflState: m.state }));
vi.mock("@/lib/nfl-week", async (original) => ({
  ...(await original<typeof import("@/lib/nfl-week")>()),
  loadLastKickoffByWeek: m.kickoffs,
}));

const week = () => resolveLiveWeek({} as never, 2026, 15);

beforeEach(() => {
  m.kickoffs.mockReset();
  m.state.mockReset();
});

describe("resolveLiveWeek", () => {
  it("takes the calendar over Sleeper and does not ask Sleeper", async () => {
    m.kickoffs.mockResolvedValue(new Map([[1, "2999-09-10T00:00:00Z"]]));
    m.state.mockResolvedValue({ season: "2026", season_type: "regular", week: 9 });
    await expect(week()).resolves.toBe(1);
    expect(m.state).not.toHaveBeenCalled();
  });

  it("falls back to Sleeper when the calendar is empty", async () => {
    m.kickoffs.mockResolvedValue(new Map());
    m.state.mockResolvedValue({ season: "2026", season_type: "regular", week: 9 });
    await expect(week()).resolves.toBe(9);
  });

  it("is null, never week 1, when the fallback fails", async () => {
    m.kickoffs.mockResolvedValue(new Map());
    m.state.mockResolvedValue(null);
    await expect(week()).resolves.toBeNull();
  });
});
