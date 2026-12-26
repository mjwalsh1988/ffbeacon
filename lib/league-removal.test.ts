import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/sleeper", () => ({
  lookupSleeperLeague: vi.fn(),
}));
vi.mock("@/lib/email/league-removal-emails", () => ({
  sendLeagueRemovalCapEmail: vi.fn(async () => ({ ok: true })),
}));

import {
  checkLeagueStillMissing,
  decideNotFound,
  handleSleeperLeagueNotFound,
  LEAGUE_NOT_FOUND_ERROR,
  LEAGUE_REMOVAL_CONFIRM_MS,
  LEAGUE_REMOVAL_DAILY_CAP,
} from "./league-removal";
import { lookupSleeperLeague } from "@/lib/sleeper";
import { sendLeagueRemovalCapEmail } from "@/lib/email/league-removal-emails";

const NOW = Date.parse("2026-09-29T12:00:00Z");
const HOUR = LEAGUE_REMOVAL_CONFIRM_MS;
const iso = (ms: number) => new Date(ms).toISOString();

describe("decideNotFound", () => {
  it("records a first sighting when there is none", () => {
    expect(decideNotFound({ sleeperMissingSince: null, lastPulsedAt: null }, NOW)).toBe(
      "record_first_sighting",
    );
  });

  it("waits while the first sighting is inside the window", () => {
    expect(
      decideNotFound({ sleeperMissingSince: iso(NOW - HOUR + 1000), lastPulsedAt: null }, NOW),
    ).toBe("wait");
  });

  it("deletes on a second answer a full window after the first", () => {
    expect(decideNotFound({ sleeperMissingSince: iso(NOW - HOUR), lastPulsedAt: null }, NOW)).toBe(
      "delete",
    );
  });

  it("starts over when the league synced successfully after the first sighting", () => {
    expect(
      decideNotFound(
        { sleeperMissingSince: iso(NOW - 3 * HOUR), lastPulsedAt: iso(NOW - 2 * HOUR) },
        NOW,
      ),
    ).toBe("record_first_sighting");
  });
});

/**
 * A fake client that records every write, and whose leagues read returns the
 * row given (or an error, standing in for the column not existing before
 * migration 0317).
 */
function fakeClient(
  opts: {
    row?: Record<string, unknown> | null;
    readError?: string;
    /** The other league the delete check asks Sleeper about. */
    known?: string | null;
    /** Answers of the two daily claims, by bucket. */
    claims?: Record<string, boolean>;
  } = {},
) {
  const known = opts.known === undefined ? "known-1" : opts.known;
  const writes: Array<{ table: string; op: string; payload?: unknown }> = [];
  const chain = (table: string, op: string, payload?: unknown) => {
    writes.push({ table, op, payload });
    const result = Promise.resolve({ error: null });
    const c = {
      eq: () => c,
      then: result.then.bind(result),
    };
    return c;
  };
  const client = {
    rpc: async (_name: string, args: { p_bucket: string }) => ({
      data: opts.claims?.[args.p_bucket] ?? true,
      error: null,
    }),
    from: (table: string) => ({
      select: () => ({
        neq: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({
                data: known ? [{ sleeper_league_id: known }] : [],
                error: null,
              }),
            }),
          }),
        }),
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve(
              opts.readError
                ? { data: null, error: { message: opts.readError } }
                : { data: opts.row ?? null, error: null },
            ),
        }),
      }),
      update: (payload: unknown) => chain(table, "update", payload),
      delete: () => chain(table, "delete"),
    }),
  };
  return { client: client as never, writes };
}

const LEAGUE = { id: "row-1", sleeper_league_id: "999" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(lookupSleeperLeague).mockResolvedValue({
    status: "found",
    league: { league_id: "known-1" } as never,
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("handleSleeperLeagueNotFound", () => {
  it("never deletes on a first sighting, and records it", async () => {
    const { client, writes } = fakeClient({ row: { sleeper_missing_since: null, last_pulsed_at: null } });

    const result = await handleSleeperLeagueNotFound(client, LEAGUE, NOW);

    expect(result.outcome).toBe("first_sighting");
    expect(writes.some((w) => w.op === "delete")).toBe(false);
    expect(writes).toContainEqual({
      table: "leagues",
      op: "update",
      payload: { sleeper_missing_since: iso(NOW) },
    });
    expect(
      writes.some(
        (w) => (w.payload as { pulse_error?: string } | undefined)?.pulse_error === LEAGUE_NOT_FOUND_ERROR,
      ),
    ).toBe(true);
  });

  it("deletes the league and its unkeyed side rows on a confirmed second sighting", async () => {
    const { client, writes } = fakeClient({
      row: { sleeper_missing_since: iso(NOW - 2 * HOUR), last_pulsed_at: iso(NOW - 3 * HOUR) },
    });

    const result = await handleSleeperLeagueNotFound(client, LEAGUE, NOW);

    expect(result.outcome).toBe("deleted");
    const deleted = writes.filter((w) => w.op === "delete").map((w) => w.table);
    expect(deleted).toEqual(
      expect.arrayContaining([
        "draft_selections",
        "on_the_clock_draft_cache",
        "trade_suggestion_declines",
        "leagues",
      ]),
    );
    // The league row goes last, so a side-table failure leaves the retry in place.
    expect(deleted[deleted.length - 1]).toBe("leagues");
    // Pending jobs are closed, not deleted.
    expect(writes).toContainEqual(
      expect.objectContaining({ table: "league_sync_jobs", op: "update" }),
    );
  });

  const due = { sleeper_missing_since: iso(NOW - 2 * HOUR), last_pulsed_at: null };

  it.each([
    ["Sleeper says the known league is gone too", { status: "not_found" as const }],
    ["the known league request fails", { status: "failed" as const }],
  ])("keeps the league when %s", async (_name, answer) => {
    vi.mocked(lookupSleeperLeague).mockResolvedValue(answer);
    const { client, writes } = fakeClient({ row: due });

    const result = await handleSleeperLeagueNotFound(client, LEAGUE, NOW);

    expect(result).toEqual({ outcome: "held", reason: "known_league_unconfirmed" });
    expect(lookupSleeperLeague).toHaveBeenCalledWith("known-1");
    expect(writes.some((w) => w.op === "delete")).toBe(false);
  });

  it("keeps the league when there is no other league to ask about", async () => {
    const { client, writes } = fakeClient({ row: due, known: null });
    const result = await handleSleeperLeagueNotFound(client, LEAGUE, NOW);
    expect(result.outcome).toBe("held");
    expect(writes.some((w) => w.op === "delete")).toBe(false);
  });

  it("stops at the daily cap and emails the owner once", async () => {
    const capped = fakeClient({ row: due, claims: { "league-removal": false } });
    const result = await handleSleeperLeagueNotFound(capped.client, LEAGUE, NOW);
    expect(result).toEqual({ outcome: "held", reason: "daily_cap" });
    expect(capped.writes.some((w) => w.op === "delete")).toBe(false);
    expect(sendLeagueRemovalCapEmail).toHaveBeenCalledWith({
      occurredAt: iso(NOW),
      cap: LEAGUE_REMOVAL_DAILY_CAP,
    });

    vi.mocked(sendLeagueRemovalCapEmail).mockClear();
    const told = fakeClient({
      row: due,
      claims: { "league-removal": false, "league-removal-cap-email": false },
    });
    await handleSleeperLeagueNotFound(told.client, LEAGUE, NOW);
    expect(sendLeagueRemovalCapEmail).not.toHaveBeenCalled();
  });

  it("deletes nothing when the sighting column cannot be read (before migration 0317)", async () => {
    const { client, writes } = fakeClient({ readError: "column does not exist" });

    const result = await handleSleeperLeagueNotFound(client, LEAGUE, NOW);

    expect(result.outcome).toBe("error");
    expect(writes.some((w) => w.op === "delete")).toBe(false);
  });
});

describe("checkLeagueStillMissing", () => {
  it("a failed request touches nothing", async () => {
    vi.mocked(lookupSleeperLeague).mockResolvedValue({ status: "failed" });
    const { client, writes } = fakeClient();

    expect(await checkLeagueStillMissing(client, LEAGUE, NOW)).toEqual({ status: "failed" });
    expect(writes).toEqual([]);
  });

  it("a league Sleeper serves again loses its not-found error and its sighting", async () => {
    vi.mocked(lookupSleeperLeague).mockResolvedValue({
      status: "found",
      league: { league_id: "999" } as never,
    });
    const { client, writes } = fakeClient();

    expect((await checkLeagueStillMissing(client, LEAGUE, NOW)).status).toBe("found");
    expect(writes).toContainEqual({
      table: "leagues",
      op: "update",
      payload: { sleeper_missing_since: null },
    });
    expect(writes.some((w) => w.op === "delete")).toBe(false);
  });
});
