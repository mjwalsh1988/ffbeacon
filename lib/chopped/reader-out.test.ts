import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadChoppedOutTeam } from "./reader-out";

const m = vi.hoisted(() => ({ loadLeague: vi.fn(), loadRosters: vi.fn(), week: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/live-week", () => ({ resolveLiveWeek: m.week }));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: m.loadLeague,
  loadRosters: m.loadRosters,
}));

const load = () => loadChoppedOutTeam({} as never, "row-1", 3);

beforeEach(() => {
  m.loadLeague.mockClear();
  m.loadLeague.mockResolvedValue({ chopped: true, season: 2026, playoffWeekStart: 15 });
  m.loadRosters.mockResolvedValue([{ sleeperRosterId: 3, teamName: "Axed", eliminatedWeek: 12 }]);
  m.week.mockResolvedValue(13);
});

describe("loadChoppedOutTeam", () => {
  it("names the team chopped before the live week", async () => {
    await expect(load()).resolves.toEqual({ week: 12, teamName: "Axed" });
  });

  it("is null during the chop week itself", async () => {
    m.week.mockResolvedValue(12);
    await expect(load()).resolves.toBeNull();
  });

  it("takes a recorded elimination as out when the week is unknown", async () => {
    m.week.mockResolvedValue(null);
    await expect(load()).resolves.toEqual({ week: 12, teamName: "Axed" });
  });

  it("reads nothing when the held metadata is not a chopped type league", async () => {
    for (const metadata of [{ settings: { type: 2 } }, {}, null]) {
      await expect(loadChoppedOutTeam({} as never, "row-1", 3, metadata)).resolves.toBeNull();
    }
    expect(m.loadLeague).not.toHaveBeenCalled();
  });

  it("still reads a chopped type league when its metadata is held", async () => {
    await expect(
      loadChoppedOutTeam({} as never, "row-1", 3, { settings: { type: 3 } }),
    ).resolves.toEqual({ week: 12, teamName: "Axed" });
    expect(m.loadLeague).toHaveBeenCalledTimes(1);
  });

  it("is null in a league that does not chop", async () => {
    m.loadLeague.mockResolvedValue({ chopped: false });
    await expect(load()).resolves.toBeNull();
  });
});
