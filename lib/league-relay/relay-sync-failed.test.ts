/**
 * A league Sleeper did not fully answer for: the run records an error and posts
 * nothing from the stored rows.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-pulse", () => ({
  pulseLeagueCore: vi.fn(async () => ({
    ok: true,
    leagueRowId: "lg",
    syncFailed: "Sleeper did not answer for: rosters",
  })),
  pulseLeagueDerived: vi.fn(async () => ({ transactions: 0, scoresFailed: false })),
}));
vi.mock("@/lib/sleeper", () => ({ getNflState: vi.fn() }));
vi.mock("@/lib/league-schedule/data", () => ({}));
vi.mock("@/lib/league-signal-check", () => ({}));
vi.mock("./trade-impact", () => ({}));
vi.mock("./settings", async () => {
  const { DEFAULT_LEAGUE_RELAY_SETTINGS: d } = await import("./default-settings");
  return { loadLeagueRelaySettings: vi.fn(async () => ({ ...d, enabled: true })) };
});
vi.mock("./load", () => ({}));
vi.mock("./post", () => ({
  claimAndSend: vi.fn(),
  claimHour: vi.fn(),
  readRetryAllowed: vi.fn(),
  releaseStaleClaims: vi.fn(async () => ({ released: 0, closed: 0 })),
}));

import { pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { claimAndSend } from "./post";
import { runLeagueRelay } from "./relay";

describe("runLeagueRelay: a partial sync", () => {
  it("records the error and neither derives nor sends", async () => {
    const updates: Array<Record<string, unknown>> = [];
    const row = { id: "c", league_id: "lg", sleeper_league_id: "sl", watermark_at: "" };
    const admin = {
      from() {
        const builder: unknown = new Proxy(
          {},
          {
            get: (_target, name: string) =>
              name === "then"
                ? (resolve: (value: unknown) => unknown) => resolve({ data: [row], error: null })
                : (...args: unknown[]) => {
                    if (name === "update") updates.push(args[0] as Record<string, unknown>);
                    return builder;
                  },
          },
        );
        return builder;
      },
    };

    const result = await runLeagueRelay(admin as never, {
      now: new Date("2026-09-23T12:00:00.000Z"),
    });

    expect(updates.filter((u) => "sync_status" in u)).toEqual([
      expect.objectContaining({ sync_status: "error" }),
    ]);
    expect(result.failedSteps).toEqual([expect.stringContaining("sync failed")]);
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
    expect(claimAndSend).not.toHaveBeenCalled();
  });
});

describe("runLeagueRelay: scores that did not come back", () => {
  it("records an error for the league", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValueOnce({ ok: true, leagueRowId: "lg" } as never);
    vi.mocked(pulseLeagueDerived).mockResolvedValueOnce({ transactions: 0, scoresFailed: true });
    const updates: Array<Record<string, unknown>> = [];
    const row = { id: "c", league_id: "lg", sleeper_league_id: "sl", watermark_at: "" };
    const builder: unknown = new Proxy(
      {},
      {
        get: (_target, name: string) =>
          name === "then"
            ? (resolve: (value: unknown) => unknown) => resolve({ data: [row], error: null })
            : (...args: unknown[]) => {
                if (name === "update") updates.push(args[0] as Record<string, unknown>);
                return builder;
              },
      },
    );

    await runLeagueRelay({ from: () => builder } as never, {
      now: new Date("2026-09-23T12:00:00.000Z"),
    });

    expect(updates.filter((u) => "sync_status" in u)).toEqual([
      expect.objectContaining({
        sync_status: "error",
        sync_detail: "The league synced, but Sleeper did not return all of its scores.",
      }),
    ]);
  });
});
