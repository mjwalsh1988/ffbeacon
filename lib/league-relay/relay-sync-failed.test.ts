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
vi.mock("./load", () => ({
  loadRelayLeague: vi.fn(async () => null),
  loadRelayTeams: vi.fn(async () => new Map()),
  loadPulseRanks: vi.fn(async () => new Map()),
  resolveRelayContext: vi.fn(async () => ({})),
}));
vi.mock("@/lib/league-matchups", () => ({
  resolveCurrentWeek: vi.fn(() => 3),
  syncLeagueMatchups: vi.fn(),
}));
vi.mock("./post", () => ({
  claimAndSend: vi.fn(),
  claimHour: vi.fn(),
  readRetryAllowed: vi.fn(),
  releaseStaleClaims: vi.fn(async () => ({ released: 0, closed: 0 })),
}));

import { pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { DEFAULT_LEAGUE_RELAY_SETTINGS } from "./default-settings";
import { loadRelayLeague } from "./load";
import { claimAndSend } from "./post";
import { loadLeagueRelaySettings } from "./settings";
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

/** A client that answers every read of one table with the same value. */
function tableClient(answers: Record<string, unknown>, updates: Array<Record<string, unknown>>) {
  return {
    from(table: string) {
      const builder: unknown = new Proxy(
        {},
        {
          get: (_target, name: string) =>
            name === "then"
              ? (resolve: (value: unknown) => unknown) => resolve(answers[table])
              : (...args: unknown[]) => {
                  if (name === "update") updates.push(args[0] as Record<string, unknown>);
                  return builder;
                },
        },
      );
      return builder;
    },
  } as never;
}

const community = {
  data: [{ id: "c", league_id: "lg", sleeper_league_id: "sl", watermark_at: "" }],
  error: null,
};
const at = new Date("2026-09-23T12:00:00.000Z");

describe("runLeagueRelay: transactions that did not come back", () => {
  async function detailFor(leagues: unknown) {
    vi.mocked(pulseLeagueCore).mockResolvedValueOnce({ ok: true, leagueRowId: "lg" } as never);
    const updates: Array<Record<string, unknown>> = [];
    await runLeagueRelay(tableClient({ community_leagues: community, leagues }, updates), {
      now: at,
    });
    return updates.find((u) => "sync_status" in u);
  }

  it("records an error when the capture names transactions", async () => {
    const update = await detailFor({
      data: { capture_error: "incomplete: transactions, brackets" },
      error: null,
    });
    expect(update).toMatchObject({
      sync_status: "error",
      sync_detail: "The league synced, but its transactions could not be fetched.",
    });
  });

  it("says it in the run's own note, which Run now reads out", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValueOnce({ ok: true, leagueRowId: "lg" } as never);
    vi.mocked(pulseLeagueDerived).mockResolvedValueOnce({ transactions: 0, scoresFailed: true });
    // No message budget and no matchup posts: the run goes straight to its note.
    const d = DEFAULT_LEAGUE_RELAY_SETTINGS;
    vi.mocked(loadLeagueRelaySettings).mockResolvedValueOnce({
      ...d,
      enabled: true,
      sync: { ...d.sync, max_messages_per_league_per_run: 0 },
      channels: {
        ...d.channels,
        matchup_preview: { ...d.channels.matchup_preview, enabled: false },
        matchup_recap: { ...d.channels.matchup_recap, enabled: false },
      },
    });
    vi.mocked(loadRelayLeague).mockResolvedValueOnce({
      id: "lg",
      name: "My League",
      season: "2026",
      sleeperLeagueId: "sl",
      metadata: {},
    } as never);
    const leagues = { data: { capture_error: "incomplete: transactions" }, error: null };

    const result = await runLeagueRelay(
      tableClient({ community_leagues: community, leagues }, []),
      { now: at },
    );

    expect(result.notes).toContain(
      "My League: synced, 0 posted, 0 not. The league synced, but its transactions could not be fetched. The league synced, but Sleeper did not return all of its scores.",
    );
  });

  it("stays ok when only another stage failed", async () => {
    const update = await detailFor({ data: { capture_error: "incomplete: brackets" }, error: null });
    expect(update).toMatchObject({ sync_status: "ok", sync_detail: null });
  });

  it("does not report ok when the check itself fails", async () => {
    const update = await detailFor({ data: null, error: { message: "down" } });
    expect(update).toMatchObject({ sync_status: "error" });
  });
});

describe("runLeagueRelay: a league that is not active", () => {
  it("says so when one league was asked for", async () => {
    const result = await runLeagueRelay(
      tableClient({ community_leagues: { data: [], error: null } }, []),
      { now: at, leagueId: "lg" },
    );
    expect(result.notes).toContain("That league is paused or not nominated.");
  });
});
