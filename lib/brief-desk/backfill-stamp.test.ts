import { afterEach, describe, expect, it, vi } from "vitest";

// A Relay quoted only inside a data block is stamped with its edition when a
// backfill redo is applied.

const LIVE = "00000000-0000-4000-8000-000000000001";

const state = vi.hoisted(() => ({
  stamped: [] as string[],
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {} }));
vi.mock("@/lib/beacon-brief/ai", () => ({ logBeaconBrief: async () => {} }));
vi.mock("./bundle", () => ({ buildBundle: async () => null }));
vi.mock("./edition-write", () => ({ buildValidationContext: () => ({}), editionArticleMetadata: () => ({}) }));
vi.mock("./validate-draft", () => ({ validateDraft: () => ({}), textProblemsIn: () => [] }));
vi.mock("./publish", () => ({ assembleContentMd: () => "" }));
vi.mock("./draft-schema", () => ({
  draftSchema: {
    safeParse: () => ({
      success: true,
      data: { sections: [], blocks: [{ options: { relay_id: "block-relay" } }], players: [] },
    }),
  },
}));

import { applyBackfill } from "./backfill";

function fakeAdmin() {
  const from = (table: string) => {
    let op = "select";
    const filters: Record<string, unknown> = {};
    const run = () => {
      if (op !== "select") return { data: [{ id: "x" }], error: null };
      if (table === "articles") {
        return filters.id === LIVE
          ? { data: { id: LIVE, slug: "s", status: "published", metadata: {} }, error: null }
          : { data: { id: "redo", status: "draft", metadata: { backfill_of: LIVE } }, error: null };
      }
      if (table === "brief_editions") return { data: { id: "e", season: 2026, week: 1 }, error: null };
      return { data: table === "relays" ? [] : null, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: () => ((op = "insert"), q),
      update: () => ((op = "update"), q),
      upsert: () => ((op = "upsert"), q),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: unknown) => ((filters[k] = v), q),
      in: (_k: string, ids: string[]) => {
        if (table === "relays" && op === "update") state.stamped.push(...ids);
        return q;
      },
      order: () => q,
      limit: () => q,
      maybeSingle: async () => run(),
      then: (resolve: (v: unknown) => unknown) => resolve(run()),
    };
    return q;
  };
  return { from } as never;
}

afterEach(() => vi.unstubAllEnvs());

describe("applyBackfill", () => {
  it("stamps a Relay that only a block quotes", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await applyBackfill(fakeAdmin(), { editionId: "e", reviewedBy: "owner" });
    expect(res.ok).toBe(true);
    expect(state.stamped).toEqual(["block-relay"]);
  });
});
