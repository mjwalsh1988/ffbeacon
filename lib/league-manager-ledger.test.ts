/**
 * The Manager Ledger retry backoff: a failed run records the fingerprint it was
 * attempted with, so it waits out the retry window even though the stored rows
 * still carry an older one.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: vi.fn(async () => ({})),
}));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => false }));
vi.mock("@/lib/manager-ledger/load", () => ({
  buildIneligibleIds: vi.fn(() => new Map()),
  loadLedgerLeague: vi.fn(),
  loadRosters: vi.fn(),
  loadSettledWeeks: vi.fn(),
  loadLedgerTransactions: vi.fn(),
  loadLedgerDraftPicks: vi.fn(),
  loadLedgerPlayers: vi.fn(),
}));

import {
  managerLedgerIsStale,
  refreshManagerLedger,
  runWithVerdict,
} from "./league-manager-ledger";
import { loadLedgerLeague, loadRosters } from "@/lib/manager-ledger/load";

const attempted = () => new Date().toISOString();

/** Every table answers with fixed rows; league updates are recorded. */
function fakeClient(tables: Record<string, unknown>) {
  const updates: Array<Record<string, unknown>> = [];
  const client = {
    from(table: string) {
      const result = { data: tables[table] ?? null, error: null, count: 0 };
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "eq", "order", "limit"]) builder[name] = () => builder;
      builder.maybeSingle = () => Promise.resolve(result);
      builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
      builder.update = (payload: Record<string, unknown>) => {
        updates.push(payload);
        return { eq: () => Promise.resolve({ error: null }) };
      };
      return builder;
    },
  };
  return { client: client as never, updates };
}

const gate = async () =>
  ({
    league: { season: 2026 },
    fingerprint: "now",
    fingerprintInput: { gradedWeekCount: 3 },
  }) as never;

const errorRow = (detail: string) => ({
  last_pulsed_at: null,
  manager_ledger_status: "error",
  manager_ledger_detail: detail,
  manager_ledger_attempted_at: attempted(),
});

const storedRows = {
  league_manager_ledger_cache: {
    fingerprint: "older",
    model_version: "ledger-0",
    generated_at: attempted(),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("managerLedgerIsStale after a failed run", () => {
  it("waits when the inputs match the failed attempt", async () => {
    const { client } = fakeClient(storedRows);
    await expect(
      managerLedgerIsStale(client, "l1", 2026, gate, errorRow("boom [attempted fp=now]")),
    ).resolves.toBe(false);
  });

  it("retries when the inputs changed since the failed attempt", async () => {
    const { client } = fakeClient(storedRows);
    await expect(
      managerLedgerIsStale(client, "l1", 2026, gate, errorRow("boom [attempted fp=before]")),
    ).resolves.toBe(true);
  });

  it("compares with the stored rows when no fingerprint was recorded", async () => {
    const { client } = fakeClient(storedRows);
    await expect(
      managerLedgerIsStale(client, "l1", 2026, gate, errorRow("boom")),
    ).resolves.toBe(true);
  });
});

describe("refreshManagerLedger", () => {
  it("records the gate fingerprint on a failed run, after the 500 character cut", async () => {
    vi.mocked(loadLedgerLeague).mockResolvedValue({
      season: 2026,
      sleeperLeagueId: "s1",
      rosterPositions: ["QB", "BN"],
      rules: {},
    } as never);
    vi.mocked(loadRosters).mockRejectedValue(new Error("x".repeat(900)));
    const { client, updates } = fakeClient({ leagues: { season: 2026 } });

    await refreshManagerLedger(client, "l1", { force: true });

    const detail = String(updates.at(-1)?.manager_ledger_detail);
    expect(detail.startsWith(`${"x".repeat(500)} [attempted fp=`)).toBe(true);
    expect(detail.endsWith("]")).toBe(true);
  });

  it("records it on a failed manual run, which passes no gate", async () => {
    vi.mocked(loadLedgerLeague).mockResolvedValue({
      season: 2026,
      sleeperLeagueId: "s1",
      rosterPositions: ["QB", "BN"],
      rules: {},
    } as never);
    vi.mocked(loadRosters).mockRejectedValue(new Error("rosters down"));
    const { client, updates } = fakeClient({});

    const result = await runWithVerdict(client, "l3", {}, attempted());

    expect(result).toEqual({ ok: false, error: "rosters down" });
    expect(String(updates.at(-1)?.manager_ledger_detail)).toMatch(
      /^rosters down \[attempted fp=.+\]$/,
    );
  });

  it("records none when the gate itself throws", async () => {
    vi.mocked(loadLedgerLeague).mockRejectedValue(new Error("league down"));
    const { client, updates } = fakeClient({ leagues: { season: 2026 } });

    await refreshManagerLedger(client, "l2", { force: true });

    expect(updates.at(-1)?.manager_ledger_detail).toBe("league down");
  });
});
