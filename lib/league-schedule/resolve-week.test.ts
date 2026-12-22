import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveScheduleWeek } from "./data";

const m = vi.hoisted(() => ({ kickoffs: vi.fn(), state: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/sleeper", () => ({ getNflState: m.state, getNflHomeAwayMap: vi.fn() }));
vi.mock("@/lib/nfl-week", async (original) => ({
  ...(await original<typeof import("@/lib/nfl-week")>()),
  loadLastKickoffByWeek: m.kickoffs,
}));

beforeEach(() => {
  m.kickoffs.mockReset();
  m.state.mockReset();
});

describe("resolveScheduleWeek", () => {
  it("answers from the kickoff calendar without asking for the state", async () => {
    // A kickoff far in the future keeps week 1 the live one whenever this runs.
    m.kickoffs.mockResolvedValue(new Map([[1, "2999-09-10T00:00:00Z"]]));
    await expect(resolveScheduleWeek(2026, 15)).resolves.toBe(1);
    expect(m.state).not.toHaveBeenCalled();
  });

  it("falls back to the state when the calendar is empty", async () => {
    m.kickoffs.mockResolvedValue(new Map());
    m.state.mockResolvedValue({ season: "2026", season_type: "regular", week: 7 });
    await expect(resolveScheduleWeek(2026, 15)).resolves.toBe(7);
  });

  it("is null when the state request failed", async () => {
    m.kickoffs.mockResolvedValue(new Map());
    m.state.mockResolvedValue(null);
    await expect(resolveScheduleWeek(2026, 15)).resolves.toBeNull();
  });

  it("is 19 for a past season", async () => {
    m.kickoffs.mockResolvedValue(new Map());
    m.state.mockResolvedValue({ season: "2026", season_type: "regular", week: 7 });
    await expect(resolveScheduleWeek(2025, 15)).resolves.toBe(19);
  });
});
