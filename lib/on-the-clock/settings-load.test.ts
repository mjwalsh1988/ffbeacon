/** The settings loader caches a successful read and never a failed one. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "./default-settings";
import { loadOnTheClockSettings, readOnTheClockSettings } from "./settings";

type Answer = { data: { settings: unknown } | null; error: { message: string } | null };

const failed: Answer = { data: null, error: { message: "connection lost" } };
const stored: Answer = { data: { settings: { feature: { enabled: true } } }, error: null };
const noRow: Answer = { data: null, error: null };

function client(...answers: Answer[]) {
  const read = vi.fn();
  for (const answer of answers) read.mockResolvedValueOnce(answer);
  const supabase = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: read }) }) }),
  } as unknown as Parameters<typeof loadOnTheClockSettings>[0];
  return { supabase, read };
}

beforeEach(() => {
  bustMemo("settings:on_the_clock");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadOnTheClockSettings caching", () => {
  it("answers a failed read with the defaults and reads again next time", async () => {
    const { supabase, read } = client(failed, failed);
    expect(await loadOnTheClockSettings(supabase)).toEqual(DEFAULT_ON_THE_CLOCK_SETTINGS);
    expect(await loadOnTheClockSettings(supabase)).toEqual(DEFAULT_ON_THE_CLOCK_SETTINGS);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("returns the stored settings on the call after a failure", async () => {
    const { supabase, read } = client(failed, stored);
    expect((await loadOnTheClockSettings(supabase)).feature.enabled).toBe(false);
    expect((await loadOnTheClockSettings(supabase)).feature.enabled).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("tells a failed read from the feature being off, and does not cache it", async () => {
    const { supabase, read } = client(failed, noRow);
    expect(await readOnTheClockSettings(supabase)).toEqual({ ok: false });
    expect(await readOnTheClockSettings(supabase)).toEqual({
      ok: true,
      settings: DEFAULT_ON_THE_CLOCK_SETTINGS,
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("caches a successful read", async () => {
    const { supabase, read } = client(stored);
    expect((await loadOnTheClockSettings(supabase)).feature.enabled).toBe(true);
    expect((await loadOnTheClockSettings(supabase)).feature.enabled).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("caches a successful read that finds no row", async () => {
    const { supabase, read } = client(noRow);
    expect(await loadOnTheClockSettings(supabase)).toEqual(DEFAULT_ON_THE_CLOCK_SETTINGS);
    expect(await loadOnTheClockSettings(supabase)).toEqual(DEFAULT_ON_THE_CLOCK_SETTINGS);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
