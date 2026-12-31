/**
 * The Decisions page when the league's newest moves did not come in: nothing is
 * graded, the stored ledger is what shows, and one announced line says so.
 */
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const m = vi.hoisted(() => ({
  refresh: vi.fn(async () => {}),
  load: vi.fn(async () => null),
  movesStored: true,
  status: null as string | null,
  cached: false,
  selects: [] as string[],
  start: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => {
  const client = {
    from: () => {
      const b = {
        select: (columns: string) => {
          m.selects.push(columns);
          return b;
        },
        eq: () => b,
        maybeSingle: async () => ({
          data: {
            id: "L",
            name: "Home League",
            season: 2026,
            manager_ledger_status: m.status,
            capture_error: "incomplete: transactions",
            frozen_at: null,
          },
          error: null,
        }),
      };
      return b;
    },
  };
  return { createAdminClient: () => client, createClient: async () => client };
});
vi.mock("@/lib/league-synced-page", () => ({
  getSyncedLeague: async () => ({ status: "ok", cached: m.cached }),
}));
vi.mock("@/lib/manager-ledger/derived-pass", () => ({
  startLedgerDerivedPass: (...args: unknown[]) => {
    m.start(...args);
    return { movesStored: Promise.resolve(m.movesStored), done: Promise.resolve() };
  },
}));
vi.mock("@/lib/league-manager-ledger", () => ({ refreshManagerLedger: m.refresh }));
vi.mock("@/lib/league-manager-ledger-data", async (load) => ({
  ...(await load<typeof import("@/lib/league-manager-ledger-data")>()),
  loadManagerLedgerView: m.load,
}));
vi.mock("@/lib/league-positional-war-data", () => ({ loadViewerCandidates: async () => [] }));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: null }) }));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "none" }),
}));
vi.mock("@/lib/league-header-data", () => ({
  loadLeagueHeaderActions: async () => ({ otherLeagues: [] }),
}));
vi.mock("@/lib/league-masthead", () => ({ leagueMastheadProps: () => ({}) }));
vi.mock("@/components/league-shell", () => ({
  LeagueShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import Page from "./page";

const LINE =
  /<div role="status">.*The newest moves in this league could not be brought in yet, so nothing new has been graded\. Check back in about 15 minutes\./;

const settled = (tree: ReactElement) =>
  new Promise<string>((resolve, reject) => {
    const out = new PassThrough();
    let html = "";
    out.on("data", (chunk) => (html += String(chunk)));
    out.on("end", () => resolve(html));
    const { pipe } = renderToPipeableStream(tree, {
      onAllReady: () => void pipe(out),
      onError: reject,
    });
  });
const render = async () =>
  settled(
    await Page({
      params: Promise.resolve({ league_id: "123" }),
      searchParams: Promise.resolve({}),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.movesStored = true;
  m.status = null;
  m.cached = false;
  m.selects = [];
});

describe("the Decisions page and the newest moves", () => {
  it("grades and says nothing when they are stored", async () => {
    const html = await render();
    expect(m.refresh).toHaveBeenCalledTimes(1);
    expect(html).not.toContain("newest moves");
    expect(html).toContain("ledger");
  });

  it("grades nothing, reads the stored ledger and says so when they are not", async () => {
    m.movesStored = false;
    const html = await render();
    expect(m.refresh).not.toHaveBeenCalled();
    expect(m.load).toHaveBeenCalledTimes(1);
    expect(html).toMatch(LINE);
    expect(html).toContain("No saved grades to show");
  });

  it.each([true, false])("hands the pass the capture record it read (cached: %s)", async (cached) => {
    m.cached = cached;
    await render();
    expect(m.selects[0]).toMatch(/\bcapture_error\b.*\bfrozen_at\b/);
    expect(m.start.mock.calls[0][2]).toMatchObject({
      resynced: !cached,
      capture: { capture_error: "incomplete: transactions", frozen_at: null },
    });
  });

  it("keeps the answer for a league that can never be graded", async () => {
    m.movesStored = false;
    m.status = "settled";
    const html = await render();
    expect(html).toContain("This league cannot be graded");
    expect(html).not.toContain("No saved grades to show");
  });
});
