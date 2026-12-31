/** One address per week: the other spellings move to "week-4" and nothing loops. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: m.notFound, permanentRedirect: m.redirect }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/waiver-wire/context", () => ({
  resolveWaiverContext: async () => ({
    season: 2026,
    currentWeek: 4,
    format: null,
    sourceSlug: null,
    sourceName: null,
  }),
}));
vi.mock("@/lib/waiver-wire/load", () => ({
  loadWaiverBoardForPage: vi.fn(),
  unavailableBoard: () => ({
    week: 4,
    currentWeek: 4,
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

const open = (week: string, search: Record<string, string> = {}) =>
  Page({ params: Promise.resolve({ week }), searchParams: Promise.resolve(search) });

beforeEach(() => {
  m.notFound.mockClear();
  m.redirect.mockClear();
});

describe("a weekly waiver address", () => {
  it.each(["4", "week-04"])("moves %s to week-4", async (segment) => {
    await expect(open(segment)).rejects.toThrow("REDIRECT /waiver-wire/week-4");
    expect(m.redirect).toHaveBeenCalledWith("/waiver-wire/week-4");
  });

  it("serves week-4 where it is", async () => {
    await expect(open("week-4")).resolves.toBeTruthy();
    expect(m.redirect).not.toHaveBeenCalled();
    expect(m.notFound).not.toHaveBeenCalled();
  });

  it("carries the position, format and source over and drops the rest", async () => {
    await expect(open("4", { pos: "rb", format: "ppr", source: "ffbeacon", utm_source: "x" })).rejects.toThrow(
      "REDIRECT",
    );
    expect(m.redirect).toHaveBeenCalledWith("/waiver-wire/week-4?pos=rb&format=ppr&source=ffbeacon");
  });

  it("is a plain 404 for a week too far ahead, in either spelling", async () => {
    await expect(open("9")).rejects.toThrow("NOT_FOUND");
    expect(m.redirect).not.toHaveBeenCalled();
  });
});
