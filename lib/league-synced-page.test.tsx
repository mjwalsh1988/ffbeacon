/** The shared league loader, and the guard around one league panel. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { notFound } from "next/navigation";

const state = vi.hoisted(() => ({
  pulse: {} as Record<string, unknown>,
  stored: null as unknown,
  storedError: null as null | { message: string },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "id",
  pulseLeagueCore: async () => state.pulse,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: state.stored, error: state.storedError }),
        }),
      }),
    }),
  }),
}));

import { getSyncedLeague } from "./league-synced-page";
import { guardPanel } from "./guard-league-panel";

beforeEach(() => {
  state.stored = { id: "row", last_pulsed_at: "2026-12-01T00:00:00Z" };
  state.storedError = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getSyncedLeague", () => {
  it("is not_found only when Sleeper says so", async () => {
    state.pulse = { ok: false, reason: "not_found" };
    expect(await getSyncedLeague("1")).toEqual({ status: "not_found" });
  });

  it("answers from the stored row when Sleeper is down", async () => {
    state.pulse = { ok: false, reason: "sleeper_failed" };
    expect(await getSyncedLeague("2")).toEqual({ status: "ok", league: state.stored, cached: true });
  });

  it("is failed when the stored row never finished a sync", async () => {
    state.pulse = { ok: false, reason: "sleeper_failed" };
    state.stored = { id: "row", last_pulsed_at: null };
    expect(await getSyncedLeague("6")).toEqual({ status: "failed" });
  });

  it("is failed, not missing, with no stored row", async () => {
    state.pulse = { ok: false, reason: "sleeper_failed" };
    state.stored = null;
    expect(await getSyncedLeague("3")).toEqual({ status: "failed" });
  });

  it("is failed when the stored row cannot be read", async () => {
    state.pulse = { ok: false, reason: "error" };
    state.storedError = { message: "down" };
    expect(await getSyncedLeague("4")).toEqual({ status: "failed" });
  });

  it("uses the row the sync returned", async () => {
    state.pulse = { ok: true, league: { id: "fresh" }, cached: false };
    expect(await getSyncedLeague("5")).toEqual({ status: "ok", league: { id: "fresh" }, cached: false });
  });
});

describe("guardPanel", () => {
  it("says the panel could not be loaded, and logs", async () => {
    const html = renderToStaticMarkup(
      <>
        {await guardPanel({ id: "teams", title: "Teams" }, async () => {
          throw new Error("read failed");
        })}
      </>,
    );
    expect(html).toContain("This panel could not be loaded. Reload the page to try again.");
    expect(html).toContain("Teams");
    expect(console.error).toHaveBeenCalled();
  });

  it("draws nothing for a failed offer block", async () => {
    expect(
      await guardPanel(null, async () => {
        throw new Error("read failed");
      }),
    ).toBeNull();
  });

  it("passes notFound on", async () => {
    await expect(guardPanel({ id: "teams", title: "Teams" }, async () => notFound())).rejects.toThrow();
  });
});
