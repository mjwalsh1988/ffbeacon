import { describe, expect, it } from "vitest";
import { CAPTURE_RETRY_MS, captureIsOwed } from "@/lib/league-pulse";

const NOW = Date.parse("2026-10-05T12:00:00Z");
const iso = (ago: number) => new Date(NOW - ago).toISOString();

const row = (over: Partial<Parameters<typeof captureIsOwed>[0]>) => ({
  last_pulsed_at: iso(60_000),
  capture_completed_at: null,
  capture_attempted_at: null,
  frozen_at: null,
  ...over,
});

describe("captureIsOwed", () => {
  it("is owed after a sync with no capture, or only an older one", () => {
    expect(captureIsOwed(row({}), NOW)).toBe(true);
    expect(captureIsOwed(row({ capture_completed_at: iso(120_000) }), NOW)).toBe(true);
  });

  it("is not owed once captured at or after the sync", () => {
    expect(captureIsOwed(row({ capture_completed_at: iso(30_000) }), NOW)).toBe(false);
  });

  it("waits out the retry gap after a try", () => {
    expect(captureIsOwed(row({ capture_attempted_at: iso(CAPTURE_RETRY_MS - 1000) }), NOW)).toBe(false);
    expect(captureIsOwed(row({ capture_attempted_at: iso(CAPTURE_RETRY_MS) }), NOW)).toBe(true);
  });

  it("leaves a frozen or never synced league alone", () => {
    expect(captureIsOwed(row({ frozen_at: iso(0) }), NOW)).toBe(false);
    expect(captureIsOwed(row({ last_pulsed_at: null }), NOW)).toBe(false);
  });
});
