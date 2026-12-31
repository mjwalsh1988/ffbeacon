import { beforeEach, describe, expect, it, vi } from "vitest";

// Saving an edit writes the stored draft and the article together (#78) and
// keeps the title the owner picked (#162).

const state = vi.hoisted(() => ({
  writes: [] as Array<{ table: string; values: Record<string, unknown> }>,
  fail: "",
  status: "published",
  report: {} as Record<string, unknown>,
  metadata: {} as Record<string, unknown>,
  /** Statuses answered by the article reads in turn, then `status`. */
  statuses: [] as string[],
  /** The second write of brief_editions, the restore, fails too. */
  restoreFails: false,
  clears: 0,
  articleTitle: "The picked title",
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/indexnow", () => ({ submitIndexNow: async () => {} }));
vi.mock("@/lib/beacon-brief/ai", () => ({ logBeaconBrief: async () => {} }));
vi.mock("@/lib/beacon-brief/article-cache", () => ({ clearBriefArticleCache: () => void state.clears++ }));
vi.mock("./validate-draft", () => ({ textProblemsIn: () => [] }));
vi.mock("./draft-schema", () => {
  const stored = () => ({
    title: "The first title",
    meta_description: "m",
    tl_dr: "old summary",
    sections: [],
    blocks: [],
    games: [],
    faq: [],
    title_options: [
      { title: "The first title", slug: "first" },
      { title: "The picked title", slug: "picked" },
    ],
  });
  return { draftSchema: { safeParse: (input: unknown) => ({ success: true, data: { ...stored(), ...(input as object) } }) } };
});

import { applyBackfill } from "./backfill";
import { approveEdition, updateEditionText } from "./publish";

function fakeAdmin() {
  return {
    from(table: string) {
      let values: Record<string, unknown> | null = null;
      const run = () => {
        if (values) {
          state.writes.push({ table, values });
          const again = state.writes.filter((w) => w.table === table).length > 1;
          if (state.restoreFails && table === "brief_editions" && again) return { data: null, error: { message: "still down" } };
          if (state.fail === table) return { data: null, error: { message: "database error" } };
          return { data: [{ id: "a" }], error: null };
        }
        if (table === "brief_editions") return { data: { id: "e", article_id: "a", draft_payload: {}, validation_report: state.report }, error: null };
        if (table === "articles") {
          return { data: { id: "a", slug: "s", title: state.articleTitle, status: state.statuses.shift() ?? state.status, metadata: state.metadata }, error: null };
        }
        return { data: null, error: null };
      };
      const query: Record<string, unknown> = {
        update: (v: Record<string, unknown>) => ((values = v), query),
        insert: (v: Record<string, unknown>) => ((values = v), query),
        maybeSingle: async () => {
          // The slug checks before approval find nothing taken.
          const out = run();
          return !values && table === "articles" && slugCheck ? { data: null, error: null } : out;
        },
        // No other edition closes in this period.
        then: (resolve: (v: unknown) => unknown) =>
          resolve(table === "brief_editions" && !values ? { data: [], error: null } : run()),
      };
      let slugCheck = false;
      query.neq = () => ((slugCheck = true), query);
      for (const name of ["select", "eq", "in", "order", "limit"]) query[name] = () => query;
      return query;
    },
  } as never;
}

const save = (edit: Parameters<typeof updateEditionText>[1]["edit"]) =>
  updateEditionText(fakeAdmin(), { editionId: "e", reviewedBy: "u", edit });
const written = (table: string) => state.writes.filter((w) => w.table === table).map((w) => w.values);

beforeEach(() => {
  state.writes = [];
  state.fail = "";
  state.status = "published";
  state.report = {};
  state.metadata = {};
  state.restoreFails = false;
  state.clears = 0;
});

describe("saving an edit", () => {
  it("writes the draft first and leaves the article alone when that fails", async () => {
    state.fail = "brief_editions";
    expect(await save({ tl_dr: "new summary" })).toMatchObject({ ok: false, error: expect.stringContaining("Nothing was saved") });
    expect(written("articles")).toEqual([]);
  });

  it("puts the old draft back when the article write fails", async () => {
    state.fail = "articles";
    expect(await save({ tl_dr: "new summary" })).toMatchObject({ ok: false });
    expect(written("brief_editions").at(-1)).toEqual({ draft_payload: {} });
    expect(written("article_revisions")).toEqual([]);
    // Once after the draft write and again after the restore.
    expect(state.clears).toBe(2);
  });

  it("says so when the old draft cannot be put back", async () => {
    state.fail = "articles";
    state.restoreFails = true;
    const out = await save({ tl_dr: "new summary" });
    expect(out).toMatchObject({ ok: false, error: expect.stringContaining("could not be put back (still down)") });
    expect(state.clears).toBe(2);
  });

  it("does not bring back the draft title when the title was not edited", async () => {
    expect(await save({ tl_dr: "new summary" })).toMatchObject({ ok: true });
    expect(written("articles")[0]).not.toHaveProperty("title");
    expect(written("brief_editions")[0].draft_payload).toMatchObject({ title: "The picked title", tl_dr: "new summary" });
    expect(written("article_revisions")[0]).toMatchObject({ title: "The picked title" });
  });

  it("writes a title that was edited", async () => {
    await save({ title: "A new title" });
    expect(written("articles")[0]).toMatchObject({ title: "A new title" });
  });
});

const approve = (acknowledgedMissing?: string[]) =>
  approveEdition(fakeAdmin(), {
    editionId: "e",
    reviewedBy: "u",
    postToDiscord: false,
    titleChoice: 1,
    acknowledgedMissing,
  });

describe("approving with data missing", () => {
  beforeEach(() => {
    state.status = "in_review";
    state.report = { missing_data: ["Game cards are missing: building the game data failed."] };
  });

  it("refuses without the acknowledgment and writes nothing", async () => {
    for (const seen of [undefined, [], ["something else"]]) {
      expect(await approve(seen)).toMatchObject({ ok: false, error: expect.stringContaining("Game cards are missing") });
    }
    expect(state.writes).toEqual([]);
  });

  it("publishes when the listed items were acknowledged", async () => {
    expect(await approve(["Game cards are missing: building the game data failed."])).toMatchObject({ ok: true });
  });

  it("warns when the edition record could not be stamped", async () => {
    state.report = {};
    state.fail = "brief_editions";
    expect(await approve()).toMatchObject({ ok: true, warning: expect.stringContaining("were not saved to the edition record") });
  });
});

describe("applying a redo with data missing", () => {
  it("refuses without the acknowledgment and writes nothing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    // The redo is a draft and the edition it replaces is published.
    state.statuses = ["draft", "published"];
    state.report = { missing_data: ["Game cards are missing: building the game data failed."] };
    state.metadata = { backfill_of: "00000000-0000-4000-8000-000000000001" };
    const out = await applyBackfill(fakeAdmin(), { editionId: "e", reviewedBy: "u" });
    expect(out).toMatchObject({ ok: false, error: expect.stringContaining("Game cards are missing") });
    expect(state.writes).toEqual([]);
    vi.unstubAllEnvs();
  });
});

describe("approving an off-season edition", () => {
  it("stores the picked title and slug in the draft", async () => {
    state.status = "in_review";
    const out = await approveEdition(fakeAdmin(), { editionId: "e", reviewedBy: "u", postToDiscord: false, titleChoice: 1 });
    expect(out).toMatchObject({ ok: true, slug: "picked" });
    expect(written("brief_editions")[0].draft_payload).toMatchObject({ title: "The picked title", slug: "picked" });
  });
});
