import { beforeEach, expect, it, vi } from "vitest";
import type { AdminClient } from "./results";

const mocks = vi.hoisted(() => ({ clock: vi.fn(), board: vi.fn(), settings: vi.fn(), kickoffs: vi.fn() }));
vi.mock("@/lib/start-sit/clock", () => ({ resolveSeasonClockStrict: mocks.clock }));
vi.mock("@/lib/nfl-week", async (original) => ({
  ...(await original<object>()),
  readLastKickoffByWeek: mocks.kickoffs,
}));
vi.mock("@/lib/on-the-clock/projection-board", () => ({ getProjectionBoard: mocks.board }));
vi.mock("@/lib/on-the-clock/pulse-service", () => ({ regularSeasonThroughWeek: () => 14 }));
vi.mock("@/lib/power-pulse/settings", () => ({ readPowerPulseSettingsForEdit: mocks.settings }));

import { loadRoomProjections } from "./room-projections";

const load = (finishedAt: string | null = "2026-09-10T12:00:00Z") =>
  loadRoomProjections({} as AdminClient, { scoringType: "ppr", tePremiumBonus: 0.5 }, { source: "pool-source", finishedAt });
const stored = { display: { min: 1, max: 99, sharpness: 1 }, beaconProjections: { enabled: true } };
/** One game a week, the week 1 game on Monday night Sep 14, 2026. */
const kickoffs = new Map(
  Array.from({ length: 18 }, (_, i) => [i + 1, new Date(Date.parse("2026-09-15T00:15:00Z") + i * 7 * 86_400_000).toISOString()]),
);

beforeEach(() => {
  mocks.clock.mockReset().mockResolvedValue({ season: 2026, currentWeek: 1, gradedSeason: 2025 });
  mocks.settings.mockReset().mockResolvedValue({ ok: true, invalid: false, settings: stored, updatedAt: null });
  mocks.kickoffs.mockReset().mockResolvedValue(kickoffs);
  mocks.board.mockReset().mockResolvedValue({ weeks: [1], projectionSource: "pool-source" });
});

it("reads the pool's source in the room's scoring", async () => {
  expect(await load()).toMatchObject({
    board: { weeks: [1] },
    throughWeek: 14,
    projectionWindow: { season: 2026, fromWeek: 1, throughWeek: 14 },
  });
  expect(mocks.board.mock.calls[0][1]).toMatchObject({
    source: "pool-source",
    season: 2026,
    scoringSettings: { rec: 1, bonus_rec_te: 0.5 },
  });
});

it("covers the weeks from when the draft finished, however late it is read", async () => {
  mocks.clock.mockResolvedValue({ season: 2026, currentWeek: 15, gradedSeason: 2026 });
  expect((await load("2026-12-13T12:00:00Z")).projectionWindow).toMatchObject({ fromWeek: 14 });
  expect(mocks.board.mock.calls[0][1]).toMatchObject({ fromWeek: 14 });
});

it.each([
  ["no season is projected", null, "2026-09-10T12:00:00Z"],
  ["the draft finished after the fantasy season", 2026, "2027-01-02T12:00:00Z"],
])("has none when %s", async (_label, season, finishedAt) => {
  mocks.clock.mockResolvedValue({ season, currentWeek: 1 });
  expect(await load(finishedAt)).toMatchObject({ board: null, projectionWindow: null });
  expect(mocks.board).not.toHaveBeenCalled();
});

it.each([
  ["the settings cannot be read", () => mocks.settings.mockResolvedValue({ ok: false })],
  ["the stored settings are unreadable", () => mocks.settings.mockResolvedValue({ ok: true, invalid: true, settings: stored })],
  ["the board is another engine's", () => mocks.board.mockResolvedValue({ weeks: [1], projectionSource: "other" })],
  ["the board read breaks", () => mocks.board.mockRejectedValue(new Error("boom"))],
  ["the kickoff read breaks", () => mocks.kickoffs.mockRejectedValue(new Error("boom"))],
])("throws when %s", async (_label, fail) => {
  fail();
  await expect(load()).rejects.toThrow();
});

it("throws for a room with no finish time", async () => {
  await expect(load(null)).rejects.toThrow();
});
