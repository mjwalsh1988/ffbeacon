/**
 * Every action that changes a public article or the edition list clears the
 * article cache (audit 200). The Articles screen's two saves are also covered
 * beside their own tests in app/admin/beacon-brief/article-actions.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({ clear: vi.fn() }));
vi.mock("@/lib/beacon-brief/article-cache", () => ({ clearBriefArticleCache: spies.clear }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/indexnow", () => ({ submitIndexNow: async () => {}, pingIndexNowForArticle: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin" }) }));
vi.mock("@/lib/beacon-brief/ai", () => ({
  logBeaconBrief: async () => {},
  runWebSearchResearch: async () => null,
  runStructuredCall: async () => ({
    title: "New title",
    slug: "new-story",
    meta_description: "m",
    tl_dr: "t",
    body_md: "b",
    change_summary: "c",
    fantasy_impact: true,
  }),
}));
vi.mock("@/lib/beacon-brief/merge", () => ({
  postAddsNewInformation: async () => ({ addsNewInformation: true }),
}));
vi.mock("@/lib/relays/write", () => ({
  linkRelayReference: async () => false,
  loadRelayForIngestion: async () => null,
  setRelayStatus: async () => ({}),
  RETRACT_CARD_WARNING: "w",
}));
vi.mock("@/lib/beacon-brief/queue", () => ({ enqueueQueueJob: async () => true }));
vi.mock("./../brief-desk/validate-draft", () => ({ textProblemsIn: () => [], validateDraft: () => ({}) }));
vi.mock("./../brief-desk/draft-schema", () => ({
  draftSchema: {
    safeParse: () => ({
      success: true,
      data: {
        title: "t",
        meta_description: "m",
        tl_dr: "t",
        sections: [],
        blocks: [],
        games: [],
        faq: [],
        players: [],
      },
    }),
  },
}));

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }));
const table = (name: string) => (state.tables[name] ??= []);

function fakeAdmin() {
  const from = (name: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let values: Row = {};
    const run = (one: boolean) => {
      const rows = table(name);
      if (op === "insert" || op === "upsert") {
        const row = { id: `new-${rows.length}`, ...values };
        rows.push(row);
        return { data: row, error: null, count: 0 };
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, values));
      if (op === "delete") state.tables[name] = rows.filter((r) => !hit.includes(r));
      const found = hit.map((r) => ({ ...r }));
      return { data: one ? (found[0] ?? null) : found, error: null, count: found.length };
    };
    const where = (f: (r: Row) => boolean) => (filters.push(f), q);
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      upsert: (v: Row) => ((op = "upsert"), (values = v), q),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: unknown) => where((r) => r[k] === v),
      neq: (k: string, v: unknown) => where((r) => r[k] !== v),
      is: (k: string, v: unknown) => where((r) => (r[k] ?? null) === v),
      in: (k: string, v: unknown[]) => where((r) => v.includes(r[k])),
      not: () => q,
      or: () => q,
      gt: () => q,
      gte: () => q,
      lt: () => where(() => false),
      like: () => q,
      ilike: () => q,
      contains: () => q,
      overlaps: () => q,
      filter: () => q,
      order: () => q,
      limit: () => q,
      range: () => q,
      single: async () => run(true),
      maybeSingle: async () => run(true),
      then: (resolve: (v: unknown) => unknown) => resolve(run(false)),
    };
    return q;
  };
  const rpc = async (_fn: string, args: { p_job_types?: string[] }) => {
    const jobs = table("beacon_brief_queue").filter(
      (j) => j.status === "pending" && args.p_job_types?.includes(j.job_type as string),
    );
    jobs.forEach((j) => (j.status = "processing"));
    return { data: jobs.map((j) => ({ ...j })), error: null };
  };
  return { from, rpc } as never;
}
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => fakeAdmin() }));

import {
  deleteArticle,
  deleteCategory,
  updateArticleAssignments,
  updateCategory,
} from "@/app/admin/beacon-brief/actions";
import { approveEdition, archiveEdition, rejectEdition, updateEditionText } from "@/lib/brief-desk/publish";
import { applyBackfill } from "@/lib/brief-desk/backfill";
import { approveDeletion } from "./deletion";
import { resolveReferenceMatch } from "./match-resolution";
import { runWorker } from "./worker";

const article = (over: Row = {}) =>
  table("articles").push({ id: "a", slug: "s", title: "t", status: "published", metadata: {}, ...over });
const edition = () =>
  table("brief_editions").push({ id: "e", article_id: "a", draft_payload: {}, season: "2026", week: 1, relay_ids: [] });

beforeEach(() => {
  state.tables = {};
  spies.clear.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the Articles screen", () => {
  beforeEach(() => article());

  it.each([
    ["new categories, players and teams", () => updateArticleAssignments("a", null, [], ["p"], ["t"])],
    ["a delete", () => deleteArticle("a", { deleteDiscordPost: false })],
    ["a category rename", () => updateCategory("c", "Name", "", [], 0)],
    ["a category delete", () => deleteCategory("c")],
  ])("clears the cache after %s", async (_name, act) => {
    expect(await act()).toMatchObject({ ok: true });
    expect(spies.clear).toHaveBeenCalled();
  });
});

describe("the Brief desk", () => {
  const input = { editionId: "e", reviewedBy: "owner" };
  const LIVE = "00000000-0000-4000-8000-000000000001";

  it.each([
    [
      "approve",
      "in_review",
      () => approveEdition(fakeAdmin(), { ...input, postToDiscord: false, titleChoice: null }),
    ],
    ["reject", "in_review", () => rejectEdition(fakeAdmin(), { ...input, notes: "no" })],
    ["archive", "rejected", () => archiveEdition(fakeAdmin(), input)],
    ["edit", "published", () => updateEditionText(fakeAdmin(), { ...input, edit: { title: "x" } })],
  ])("clears the cache on %s", async (_name, status, act) => {
    article({ status });
    edition();
    expect(await act()).toMatchObject({ ok: true });
    expect(spies.clear).toHaveBeenCalled();
  });

  it("clears the cache when a backfill replaces a live edition", async () => {
    vi.stubEnv("NODE_ENV", "production");
    article({ id: LIVE, article_type: "brief" });
    article({ id: "redo", article_type: "brief", origin: "brief_desk", status: "draft", metadata: { backfill_of: LIVE } });
    for (const [id, article_id] of [["e", "redo"], ["le", LIVE]]) {
      table("brief_editions").push({ id, article_id, draft_payload: {}, season: "2026", week: 1 });
    }
    const res = await applyBackfill(fakeAdmin(), input);
    expect(res).toEqual({ ok: true, slug: "s" });
    expect(spies.clear).toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});

describe("moderation", () => {
  it("clears the cache when a deletion is approved", async () => {
    article();
    table("beacon_brief_moderation").push({ id: "m", article_id: "a", status: "pending" });
    await approveDeletion(fakeAdmin(), "m", "owner");
    expect(table("articles")[0].status).toBe("archived");
    expect(spies.clear).toHaveBeenCalled();
  });

  it("clears the cache when a player is linked to an article", async () => {
    table("beacon_brief_moderation").push({ id: "m", type: "player_match", article_id: "a", status: "pending" });
    table("players").push({ id: "p" });
    await resolveReferenceMatch(fakeAdmin(), "m", "p", "owner");
    expect(spies.clear).toHaveBeenCalled();
  });
});

describe("the worker", () => {
  const job = (payload: Row) => {
    table("beacon_settings").push({ category: "beacon_brief", key: "bb_autopublish", value: true });
    table("news_ingestions").push({
      id: "i",
      text: "A long enough post about a starting running back who was ruled out for Sunday.",
      media: [],
      metadata: {},
    });
    table("beacon_brief_queue").push(
      { id: "sweep", job_type: "deletion_sweep", status: "processing" },
      { id: "j", job_type: "article_write", status: "pending", attempts: 0, payload: { ingestion_id: "i", ...payload } },
    );
  };
  const done = () => table("beacon_brief_queue").find((j) => j.id === "j");

  it("clears the cache when it publishes a new article", async () => {
    job({});
    await runWorker(fakeAdmin());
    expect(done()).toMatchObject({ status: "done" });
    expect(table("articles")).toHaveLength(1);
    expect(spies.clear).toHaveBeenCalled();
  });

  it("clears the cache when it rewrites an article", async () => {
    article();
    job({ mode: "rewrite", article_id: "a" });
    await runWorker(fakeAdmin());
    expect(done()).toMatchObject({ status: "done" });
    expect(table("articles")[0].title).toBe("New title");
    expect(spies.clear).toHaveBeenCalled();
  });
});
