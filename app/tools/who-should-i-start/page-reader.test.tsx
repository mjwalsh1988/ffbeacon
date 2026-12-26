/** What the page makes of the reader's saved account: whose team it is, and a failed read. */
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  gate: {} as unknown,
  fails: false,
  compare: "ok" as "ok" | "throws" | "partial",
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/player-search", async (original) => ({
  ...(await original<object>()),
  searchFantasyPlayers: async () => {
    throw new Error("down");
  },
}));
vi.mock("@/lib/supabase/server", () => {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "order", "limit"]) q[k] = () => q;
  q.maybeSingle = async () => ({ data: null, error: null });
  q.then = (resolve: (v: unknown) => unknown) =>
    resolve({
      data: ["a", "b"].map((slug) => ({ slug, full_name: slug, position: "WR", team: null, external_ids: null })),
      error: null,
    });
  const client = { from: () => q };
  return { createClient: async () => client, createAdminClient: () => client };
});
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveHandleGate: async (_client: unknown, _name: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return m.gate;
  },
}));
vi.mock("@/lib/start-sit/clock", async (original) => ({
  ...(await original<object>()),
  resolveSeasonClock: async () => ({ season: 2026, currentWeek: 3 }),
}));
vi.mock("@/lib/power-pulse/settings", async (original) => {
  const real = await original<typeof import("@/lib/power-pulse/settings")>();
  return { ...real, loadPowerPulseSettings: async () => real.DEFAULT_POWER_PULSE_SETTINGS };
});
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "f" }),
  resolveSourceSlug: async () => ({ slug: "ffbeacon" }),
}));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<object>()),
  getAvailableSources: async () => [],
  getActiveFormats: async () => [],
}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/projections/source", async (original) => ({
  ...(await original<object>()),
  resolveProjectionSourceForWindow: async () => null,
}));
vi.mock("./league-inputs", () => ({
  loadStartSitLeagueInputs: async () => ({
    found: true,
    failed: false,
    leagueContext: null,
    leagueScoring: null,
    valueInputs: { formatSlug: "f", sourceSlug: "ffbeacon", leagueForced: false },
  }),
}));
vi.mock("@/lib/start-sit/load", async (original) => ({
  ...(await original<object>()),
  loadStartSitBoard: async () => ({
    candidates: [],
    projections: [],
    startCount: 1,
    week: 3,
    currentWeek: 3,
    season: 2026,
    scoringLabel: "PPR",
    projectionSource: null,
    updatedAt: null,
  }),
}));
vi.mock("@/lib/start-sit/engine", () => ({ computeStartSit: () => ({}) }));
vi.mock("@/lib/beacon-breakdown", async (original) => ({
  ...(await original<object>()),
  loadBreakdown: async () => {
    if (m.compare === "throws") throw new Error("down");
    return {
      ok: true,
      result: {
        group: { sides: [], edges: {} },
        extras: new Map(),
        context: {},
        failedReads: m.compare === "partial" ? ["values", "projections"] : [],
      },
    };
  },
}));
vi.mock("./load-stats", () => ({ loadBreakdownStats: async () => [] }));
vi.mock("@/lib/breakdown/league-mode", async (original) => ({
  ...(await original<object>()),
  loadLeagueMode: async () => ({
    report: {
      league: { sleeperLeagueId: "123", name: "Home", season: 2026, scoringDescription: "PPR" },
      team: { rosterId: 1, name: "Owls", record: "1-0", ownerUserId: "s1" },
      impacts: [],
      notices: [],
    },
    notice: null,
  }),
}));

import Page from "./page";
import { BreakdownTabs, type BreakdownTab } from "./breakdown-tabs";
import { LeaguePanel } from "./league-panel";

type El = ReactElement<Record<string, unknown>>;
/** The first element in a tree of the given component. */
function find(node: ReactNode, match: (type: unknown) => boolean): El | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child as ReactNode, match);
      if (hit) return hit;
    }
    return null;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return null;
  const el = node as El;
  return match(el.type) ? el : find(el.props.children as ReactNode, match);
}

async function board() {
  const page = await Page({ searchParams: Promise.resolve({ p: "a,b", league: "123", roster: "1" }) });
  const section = find(page, (t) => typeof t === "function" && t.name === "BoardSection");
  const tree = await (section!.type as unknown as (p: unknown) => Promise<ReactNode>)(section!.props);
  const tabs = find(tree, (t) => t === BreakdownTabs)!.props.tabs as BreakdownTab[];
  const lineup = tabs.find((t) => t.id === "your-lineup")!;
  return {
    label: lineup.label,
    ownTeam: (lineup.content as El).props.ownTeam,
    gate: find(tree, (t) => t === LeaguePanel)!.props.handleGate,
  };
}

const saved = (sleeperUserId: string | null) => ({
  kind: "member-saved",
  handle: { username: "me", sleeperUserId, displayName: null, avatar: null, verifiedAt: null },
});

beforeEach(() => {
  m.fails = false;
  m.compare = "ok";
});

describe("Who Should I Start, a typed name that could not be looked up", () => {
  /** Every string the page hands to anything it renders, typed names included. */
  const text = async (p: string) => {
    const seen = new Set<unknown>();
    const out: string[] = [];
    const walk = (value: unknown) => {
      if (typeof value === "string") out.push(value as string);
      else if (value && typeof value === "object" && !seen.has(value)) {
        seen.add(value);
        for (const [key, child] of Object.entries(value)) {
          if (key !== "_owner" && key !== "_store") walk(child);
        }
      }
    };
    walk(await Page({ searchParams: Promise.resolve({ p }) }));
    return out.join(" ");
  };

  it("says a name may be missing, and does not pass it on as unknown", async () => {
    m.gate = { kind: "guest" };
    const html = await text("a,Zed Backer");
    expect(html).toContain("Some players could not be looked up just now");
    expect(html).not.toContain("Zed Backer");
  });

  it("says nothing when every entry is a known player", async () => {
    m.gate = { kind: "guest" };
    expect(await text("a,b")).not.toContain("could not be looked up");
  });
});

describe("Who Should I Start, the reader's saved account", () => {
  it.each([
    ["the saved account's own team", saved("s1"), "Your lineup", true],
    ["a looked-up team", saved("s2"), "Lineup", false],
    ["an account with no confirmed id", saved(null), "Lineup", false],
    ["a guest", { kind: "guest" }, "Lineup", false],
  ])("words the League tab for %s", async (_name, gate, label, ownTeam) => {
    m.gate = gate;
    expect(await board()).toMatchObject({ label, ownTeam });
  });

  it("marks an account that could not be read, and calls no team theirs", async () => {
    m.gate = { kind: "member-unsaved" };
    expect((await board()).gate).toEqual({ kind: "member-unsaved" });
    m.fails = true;
    expect(await board()).toMatchObject({ gate: { kind: "member-unsaved", readFailed: true }, ownTeam: false });
  });
});

describe("Who Should I Start, a comparison that did not load", () => {
  /** Every string under the board, function components unrendered. */
  const tree = async () => {
    m.gate = { kind: "guest" };
    const page = await Page({ searchParams: Promise.resolve({ p: "a,b", league: "123", roster: "1" }) });
    const section = find(page, (t) => typeof t === "function" && t.name === "BoardSection");
    return (section!.type as unknown as (p: unknown) => Promise<ReactNode>)(section!.props);
  };
  const failures = async () => {
    const out: string[] = [];
    const walk = (node: ReactNode) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object" || !("props" in node)) return;
      const el = node as El;
      if (typeof el.type === "function" && el.type.name === "LoadFailure") {
        out.push([el.props.children].flat().join(""));
      }
      if (el.type === BreakdownTabs) (el.props.tabs as BreakdownTab[]).forEach((t) => walk(t.content));
      walk(el.props.children as ReactNode);
    };
    walk(await tree());
    return out;
  };

  it("keeps the board and says the comparison could not be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.compare = "throws";
    expect(await failures()).toEqual([
      "The player comparison could not be loaded. Reload the page to try again.",
    ]);
  });

  it("names what failed, and picks no head to head leader from the rest", async () => {
    m.compare = "partial";
    const said = (await failures()).join(" | ");
    expect(said).toContain("The head to head is not worked out");
    expect(said).toContain("Some figures could not be loaded: values, projections.");
    expect(said).toContain("Projections could not be loaded.");
    expect(said).not.toContain("Reliability could not be loaded.");
  });

  it("says nothing of the kind when everything loads", async () => {
    expect(await failures()).toEqual([]);
  });
});
