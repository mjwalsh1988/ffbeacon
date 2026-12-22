import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/power-pulse/load", () => ({ loadProjections: vi.fn() }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn(() => ({ admin: true })) }));

import { loadHiddenReserveIds } from "./injury-reserve-load";
import { loadProjections } from "@/lib/power-pulse/load";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";

const supabase = {} as never;

function row(playerId: string, availability: string, points: number) {
  return { playerId, availability, ppr: points, halfPpr: points, std: points };
}

beforeEach(() => {
  vi.mocked(loadProjections).mockReset();
  vi.mocked(loadPowerPulseSettings).mockReset();
  vi.mocked(loadPowerPulseSettings).mockResolvedValue({
    beaconProjections: { enabled: false },
  } as never);
});

describe("loadHiddenReserveIds", () => {
  it("makes no query when nobody is on a reserve list", async () => {
    const hidden = await loadHiddenReserveIds({
      supabase,
      players: [
        { playerId: "a", injuryStatus: null },
        { playerId: "b", injuryStatus: "Out" },
      ],
      season: 2026,
      week: 16,
    });
    expect(hidden.size).toBe(0);
    expect(loadProjections).not.toHaveBeenCalled();
    expect(loadPowerPulseSettings).not.toHaveBeenCalled();
  });

  it("reads one week of one source for the reserve players only", async () => {
    vi.mocked(loadProjections).mockResolvedValue([
      row("out", "out", 0),
      row("back", "projected", 14.2),
    ] as never);
    const hidden = await loadHiddenReserveIds({
      supabase,
      players: [
        { playerId: "out", injuryStatus: "IR" },
        { playerId: "back", injuryStatus: "IR" },
        { playerId: "norow", injuryStatus: "IR" },
        { playerId: "well", injuryStatus: null },
      ],
      season: 2026,
      week: 16,
    });
    expect([...hidden].sort()).toEqual(["norow", "out"]);
    expect(loadProjections).toHaveBeenCalledTimes(1);
    expect(loadProjections).toHaveBeenCalledWith(
      supabase,
      ["out", "back", "norow"],
      2026,
      16,
      16,
      "sleeper",
    );
  });

  it("uses the caller's source without loading settings", async () => {
    vi.mocked(loadProjections).mockResolvedValue([] as never);
    await loadHiddenReserveIds({
      supabase,
      players: [{ playerId: "a", injuryStatus: "IR" }],
      season: 2026,
      week: 16,
      source: "ffbeacon",
    });
    expect(vi.mocked(loadProjections).mock.calls[0][5]).toBe("ffbeacon");
    expect(loadPowerPulseSettings).not.toHaveBeenCalled();
  });

  it("throws when the read fails", async () => {
    vi.mocked(loadProjections).mockRejectedValue(new Error("read failed"));
    await expect(
      loadHiddenReserveIds({
        supabase,
        players: [{ playerId: "a", injuryStatus: "IR" }],
        season: 2026,
        week: 16,
      }),
    ).rejects.toThrow("read failed");
  });

  it("passes more than 1,000 ids to the chunked loader and judges every one", async () => {
    const players = Array.from({ length: 1200 }, (_, i) => ({
      playerId: `p${i}`,
      injuryStatus: "IR",
    }));
    vi.mocked(loadProjections).mockImplementation(
      async (_db, ids) => ids.filter((_, i) => i % 2 === 0).map((id) => row(id, "projected", 5)) as never,
    );
    const hidden = await loadHiddenReserveIds({ supabase, players, season: 2026, week: 16 });
    expect(vi.mocked(loadProjections).mock.calls[0][1]).toHaveLength(1200);
    expect(hidden.size).toBe(600);
  });
});
