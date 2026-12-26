/**
 * The upgrade panel reads the curve before the chart section has rebuilt it, and
 * the read is cache()'d by its arguments. It must not share the chart's client,
 * or the chart is handed the early answer.
 */
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const seen = vi.hoisted(() => ({ chart: null as unknown, upgrade: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ role: "admin" }),
  createClient: async () => ({ role: "reader" }),
}));
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "*",
  pulseLeagueCore: async () => ({
    ok: true,
    cached: true,
    league: { id: "L", name: "Home League", season: 2026, total_rosters: 12 },
  }),
  pulseLeagueDerived: async () => {},
}));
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
vi.mock("@/lib/league-viewer", () => ({ matchViewerRoster: () => 1 }));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async () => [],
  loadPositionalWarView: async (client: unknown) => {
    seen.upgrade = client;
    return null;
  },
}));
vi.mock("@/lib/positional-war/upgrade", () => ({
  resolveUpgradePanelAvailability: async () => ({ ok: true }),
}));
vi.mock("@/components/league-war/positional-war-section", () => ({
  PositionalWarSection: ({ supabase }: { supabase: unknown }) => {
    seen.chart = supabase;
    return null;
  },
}));
vi.mock("@/components/league-war/upgrade-panel", () => ({ UpgradeWhatIfPanel: () => null }));
vi.mock("@/components/share-strip", () => ({ ShareStrip: () => null }));
vi.mock("@/components/league-shell", () => ({
  LeagueShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import Page from "./page";

const settled = (tree: ReactElement) =>
  new Promise<void>((resolve, reject) => {
    const out = new PassThrough();
    out.on("data", () => {});
    out.on("end", () => resolve());
    const { pipe } = renderToPipeableStream(tree, {
      onAllReady: () => void pipe(out),
      onError: reject,
    });
  });

describe("the upgrade panel's curve read", () => {
  it("does not use the client the chart reads with", async () => {
    await settled(
      await Page({
        params: Promise.resolve({ league_id: "123" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(seen.chart).toEqual({ role: "reader" });
    expect(seen.upgrade).toEqual({ role: "admin" });
  });
});
