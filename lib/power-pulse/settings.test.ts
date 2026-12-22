import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_POWER_PULSE_SETTINGS, loadPowerPulseSettings } from "./settings";

/** `stored` null is what row level security gives a client without the role. */
function client(stored: unknown) {
  const read = vi.fn(async () => ({
    data: stored ? { settings: stored } : null,
    error: null,
  }));
  const chain = { select: () => chain, eq: () => chain, maybeSingle: read };
  return { read, db: { from: () => chain } as never };
}

const saved = { idp: { enabled: true } };

beforeEach(() => bustMemo("settings:power_pulse"));

describe("loadPowerPulseSettings", () => {
  it("does not remember a blocked read", async () => {
    const anon = client(null);
    const admin = client(saved);
    expect(await loadPowerPulseSettings(anon.db)).toEqual(DEFAULT_POWER_PULSE_SETTINGS);
    expect((await loadPowerPulseSettings(admin.db)).idp.enabled).toBe(true);
    expect(anon.read).toHaveBeenCalledTimes(1);
  });

  it("gives a caller its own read when it joined a blocked one in flight", async () => {
    const anon = client(null);
    const admin = client(saved);
    const [first, second] = await Promise.all([
      loadPowerPulseSettings(anon.db),
      loadPowerPulseSettings(admin.db),
    ]);
    expect(first).toEqual(DEFAULT_POWER_PULSE_SETTINGS);
    expect(second.idp.enabled).toBe(true);
  });

  it("memoizes a row that was read", async () => {
    const admin = client(saved);
    await loadPowerPulseSettings(admin.db);
    await loadPowerPulseSettings(admin.db);
    expect(admin.read).toHaveBeenCalledTimes(1);
  });
});
