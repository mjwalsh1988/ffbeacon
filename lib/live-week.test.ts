import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetLiveWeekCalendar, resolveLiveWeek } from "./live-week";

const m = vi.hoisted(() => ({ kickoffs: vi.fn(), state: vi.fn() }));

vi.mock("@/lib/sleeper", () => ({ getNflState: m.state }));
vi.mock("@/lib/nfl-week", async (original) => ({
  ...(await original<typeof import("@/lib/nfl-week")>()),
  loadLastKickoffByWeek: m.kickoffs,
}));

const db = { supabaseUrl: "http://db.test" } as never;
const week = () => resolveLiveWeek(db, 2026, 15);

beforeEach(() => {
  resetLiveWeekCalendar();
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

describe("the held calendar", () => {
  const calendar = new Map([[1, "2999-09-10T00:00:00Z"]]);

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads once inside the window and again after it", async () => {
    vi.useFakeTimers();
    m.kickoffs.mockResolvedValue(calendar);
    await week();
    vi.advanceTimersByTime(59_000);
    await week();
    expect(m.kickoffs).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1_000);
    await week();
    expect(m.kickoffs).toHaveBeenCalledTimes(2);
  });

  it("judges a held calendar against the time of each call", async () => {
    vi.useFakeTimers();
    // Week 1 rolls over at Eastern midnight, 04:00 UTC in September.
    vi.setSystemTime(new Date("2026-09-15T03:59:30Z"));
    m.kickoffs.mockResolvedValue(
      new Map([
        [1, "2026-09-15T00:15:00Z"],
        [2, "2026-09-22T00:15:00Z"],
      ]),
    );
    await expect(week()).resolves.toBe(1);
    vi.advanceTimersByTime(40_000);
    await expect(week()).resolves.toBe(2);
    expect(m.kickoffs).toHaveBeenCalledTimes(1);
  });

  it("shares one read between concurrent calls", async () => {
    m.kickoffs.mockResolvedValue(calendar);
    await Promise.all([week(), week(), week()]);
    expect(m.kickoffs).toHaveBeenCalledTimes(1);
  });

  it("reads each season separately", async () => {
    m.kickoffs.mockResolvedValue(calendar);
    await week();
    await resolveLiveWeek(db, 2025, 15);
    expect(m.kickoffs).toHaveBeenCalledTimes(2);
  });

  it("shares across real clients of one database, not across databases", async () => {
    // Guards the property the key is read from against a library rename.
    m.kickoffs.mockResolvedValue(calendar);
    const ask = (url: string) => resolveLiveWeek(createClient(url, "key"), 2026, 15);
    await ask("http://localhost:54321");
    await ask("http://localhost:54321");
    expect(m.kickoffs).toHaveBeenCalledTimes(1);
    await ask("http://localhost:54322");
    expect(m.kickoffs).toHaveBeenCalledTimes(2);
  });

  it("never holds an empty answer, and falls back each time", async () => {
    m.kickoffs.mockResolvedValue(new Map());
    m.state.mockResolvedValue({ season: "2026", season_type: "regular", week: 9 });
    await expect(week()).resolves.toBe(9);
    await expect(week()).resolves.toBe(9);
    expect(m.kickoffs).toHaveBeenCalledTimes(2);
    expect(m.state).toHaveBeenCalledTimes(2);
  });

  it("never holds a rejected read", async () => {
    m.kickoffs.mockRejectedValueOnce(new Error("down")).mockResolvedValue(calendar);
    await expect(week()).rejects.toThrow("down");
    await expect(week()).resolves.toBe(1);
  });
});
