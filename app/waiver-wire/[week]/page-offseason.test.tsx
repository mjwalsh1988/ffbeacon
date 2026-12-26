/** After week 18 a weekly page never links to a week 19 that does not exist. */
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ currentWeek: 19 }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/waiver-wire/context", () => ({
  resolveWaiverContext: async () => ({
    season: 2026,
    currentWeek: m.currentWeek,
    format: null,
    sourceSlug: null,
    sourceName: null,
  }),
}));
vi.mock("@/lib/waiver-wire/load", () => ({
  loadWaiverBoardForPage: vi.fn(),
  unavailableBoard: () => ({
    week: 5,
    currentWeek: m.currentWeek,
    season: 2026,
    savedAt: null,
    rows: [],
    hotClaims: [],
    emptyReason: "read-failed",
    assumptions: { formatName: "PPR", claimWeeks: null },
  }),
}));
vi.mock("@/lib/waiver-wire/budgets", () => ({
  loadBudgetSpreadCached: async () => ({ total: 0, buckets: [], otherLeagues: 0 }),
}));

import Page from "./page";

/** Every string and href in the tree, components left unrendered. */
async function read() {
  const tree = await Page({
    params: Promise.resolve({ week: "week-5" }),
    searchParams: Promise.resolve({}),
  });
  const out: string[] = [];
  const walk = (node: ReactNode) => {
    if (typeof node === "string" || typeof node === "number") out.push(String(node));
    else if (Array.isArray(node)) node.forEach(walk);
    else if (isValidElement<Record<string, unknown>>(node)) {
      for (const key of ["href", "description"]) {
        if (typeof node.props[key] === "string") out.push(node.props[key] as string);
      }
      walk(node.props.children as ReactNode);
    }
  };
  walk(tree);
  return out;
}

describe("a weekly waiver page in the offseason", () => {
  it("links to the waiver page and says no claims are left", async () => {
    m.currentWeek = 19;
    const out = await read();
    expect(out).toContain("/waiver-wire");
    expect(out).toContain("Open the offseason waiver wire page");
    expect(out.join(" ")).not.toContain("/waiver-wire/week-19");
    expect(out.join(" ")).not.toContain("open this week's board");
    expect(out.join(" ")).toContain("The 2026 regular season is over, so there are no claims left to make.");
  });

  it("keeps the live week link during the season", async () => {
    m.currentWeek = 8;
    const out = await read();
    expect(out).toContain("/waiver-wire/week-8");
    expect(out.join(" ")).toContain("open this week's board");
  });
});
