/**
 * A failed defender read keeps each section heading with a sentence under it,
 * and offers no scoring selector with nothing to score.
 */
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const down = () => Promise.reject(new Error("timeout"));

vi.mock("@/lib/player-profile-cache", () => ({
  loadDefenderProfileCached: down,
  loadDepthChartCached: down,
  loadLatestArticleCached: down,
  resolveProfileProjectionSourceCached: async () => "sleeper",
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ loadSavedSleeperHandle: async () => null }));

const { DefenderOverviewTab, DefenderStatsTab } = await import("./defender-tabs");
const { DefenderScoringProvider } = await import("./defender-scoring");
const { Panel } = await import("@/components/dashboard-panel");
const { LoadFailed } = await import("./load-failed");
const { QuickNews } = await import("./quick-news");

type Props = Record<string, unknown>;

function all(node: ReactNode, type: unknown): Props[] {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, type));
  if (!isValidElement(node)) return [];
  const props = node.props as Props;
  return [...(node.type === type ? [props] : []), ...all(props.children as ReactNode, type)];
}

const player = { id: "p", slug: "a-1", full_name: "A B", position: "LB", team: "DET" } as never;

describe("defender tabs with a failed read", () => {
  it("overview keeps the headings and leaves the selector out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const tree = await DefenderOverviewTab({ player, finishesLast3: [] });
    const titles = all(tree, Panel).map((p) => p.title);
    expect(titles).toEqual(expect.arrayContaining(["Depth chart", "Game log", "This week"]));
    expect(all(tree, DefenderScoringProvider)).toEqual([]);
    expect(all(tree, QuickNews)[0]).toMatchObject({ loadFailed: true });
  });

  it("statistics keeps a heading over each sentence", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const tree = await DefenderStatsTab({ player });
    expect(all(tree, Panel).map((p) => p.title)).toEqual([
      "This week",
      "Season totals",
      "Game log",
      "Positional finishes",
    ]);
    expect(all(tree, LoadFailed)).toHaveLength(4);
  });
});
