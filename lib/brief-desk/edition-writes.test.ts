import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// One published edition per period, a reject that cannot take a live edition
// down, the later Discord post, and where a replaced draft is kept.

const LIVE = "00000000-0000-4000-8000-000000000001";

vi.mock("next/cache", () => ({ revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/indexnow", () => ({ submitIndexNow: async () => {} }));
vi.mock("@/lib/beacon-brief/ai", () => ({ logBeaconBrief: async () => {} }));
vi.mock("@/lib/beacon-brief/article-cache", () => ({ clearBriefArticleCache: () => {} }));
vi.mock("./validate-draft", () => ({ textProblemsIn: () => [], validateDraft: () => ({}) }));
vi.mock("./bundle", () => ({ buildBundle: async () => null }));
vi.mock("./edition-write", () => ({ buildValidationContext: () => ({}), editionArticleMetadata: () => ({}) }));
vi.mock("./draft-schema", () => ({
  draftSchema: {
    safeParse: () => ({ success: true, data: { sections: [], blocks: [], players: [], games: [], faq: [] } }),
  },
}));

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  /** "table:op" pairs that fail. */
  fail: [] as string[],
  /** Flips the article to this status just before it is written. */
  race: "",
}));
const table = (name: string) => (state.tables[name] ??= []);

function fakeAdmin() {
  const from = (name: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let values: Row = {};
    const run = (one: boolean) => {
      if (state.fail.includes(`${name}:${op}`)) return { data: null, error: { message: "database error" } };
      if (op === "insert" || op === "upsert") {
        table(name).push({ ...values });
        return { data: values, error: null };
      }
      if (op === "update" && name === "articles" && state.race) {
        table(name).forEach((r) => (r.status = state.race));
      }
      const hit = table(name).filter((r) => filters.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, values));
      if (op === "delete") state.tables[name] = table(name).filter((r) => !hit.includes(r));
      const found = hit.map((r) => ({ ...r }));
      return { data: one ? (found[0] ?? null) : found, error: null };
    };
    const where = (f: (r: Row) => boolean) => (filters.push(f), q);
    const write = (kind: string) => (v: Row) => ((op = kind), (values = v), q);
    const q: Record<string, unknown> = {
      select: () => q,
      insert: write("insert"),
      update: write("update"),
      upsert: write("upsert"),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: unknown) => where((r) => r[k] === v),
      neq: (k: string, v: unknown) => where((r) => r[k] !== v),
      in: (k: string, v: unknown[]) => where((r) => v.includes(r[k])),
      contains: (k: string, v: Row) => where((r) => Object.entries(v).every(([a, b]) => (r[k] as Row)[a] === b)),
      filter: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => run(true),
      then: (resolve: (v: unknown) => unknown) => resolve(run(false)),
    };
    return q;
  };
  return { from } as never;
}

import { bustMemo } from "@/lib/memo-ttl";
import { applyBackfill } from "./backfill";
import { queueEditionDiscordPost } from "./discord-post";
import { approveEdition, rejectEdition } from "./publish";

const article = (over: Row = {}) =>
  table("articles").push({ id: "a", slug: "s", title: "t", status: "in_review", metadata: {}, ...over });
const edition = (over: Row = {}) =>
  table("brief_editions").push({ id: "e", article_id: "a", draft_payload: {}, period_end: "p", review_notes: null, discord_posted_at: null, ...over });
const row = (name: string, id: string) => table(name).find((r) => r.id === id)!;

beforeEach(() => {
  Object.assign(state, { tables: {}, fail: [], race: "" });
  bustMemo("settings:brief_desk");
});
afterEach(() => vi.unstubAllEnvs());

describe("approving when the period already has a published edition", () => {
  const approve = () => approveEdition(fakeAdmin(), { editionId: "e", reviewedBy: "u", postToDiscord: false, titleChoice: null });
  beforeEach(() => {
    article();
    edition();
    article({ id: "b", status: "published" });
    edition({ id: "f", article_id: "b" });
  });

  it("publishes nothing", async () => {
    expect(await approve()).toMatchObject({ ok: false, error: expect.stringContaining("already published") });
    expect(row("articles", "a").status).toBe("in_review");
  });

  it("ignores a backfill redo, which is a draft", async () => {
    row("articles", "b").status = "draft";
    expect(await approve()).toMatchObject({ ok: true });
  });

  it("publishes nothing when the other editions cannot be read", async () => {
    state.fail = ["brief_editions:select"];
    expect((await approve()).ok).toBe(false);
    expect(row("articles", "a").status).toBe("in_review");
  });
});

describe("rejecting", () => {
  const reject = () => rejectEdition(fakeAdmin(), { editionId: "e", reviewedBy: "u", notes: "Fix it" });
  beforeEach(() => {
    article();
    edition();
  });

  it("leaves an edition alone when an approve landed first", async () => {
    state.race = "published";
    expect(await reject()).toMatchObject({ ok: false, error: expect.stringContaining("no longer in review") });
    expect(row("articles", "a").status).toBe("published");
    expect(row("brief_editions", "e").review_notes).toBeNull();
  });

  it("puts the edition back in review when the notes cannot be saved", async () => {
    state.fail = ["brief_editions:update"];
    expect(await reject()).toMatchObject({ ok: false, error: expect.stringContaining("nothing was rejected") });
    expect(row("articles", "a").status).toBe("in_review");
  });

  it("warns when the review row stays open", async () => {
    state.fail = ["beacon_brief_moderation:update"];
    expect(await reject()).toMatchObject({ ok: true, warning: expect.stringContaining("could not be closed") });
  });
});

describe("posting a published edition to Discord later", () => {
  const post = () => queueEditionDiscordPost(fakeAdmin(), "e");
  const jobs = () => table("beacon_brief_queue");
  beforeEach(() => {
    table("beacon_settings").push({ key: "bd_discord_briefs_enabled", value: true, category: "brief_desk" });
    table("beacon_settings").push({ key: "bb_discord_enabled", value: true, category: "beacon_brief" });
  });

  it("queues one job", async () => {
    article({ status: "published" });
    edition();
    expect(await post()).toEqual({ ok: true });
    expect(jobs()).toHaveLength(1);
    expect(jobs()[0]).toMatchObject({ job_type: "discord_post", payload: { kind: "brief", article_id: "a" } });
    expect(await post()).toMatchObject({ ok: false, error: expect.stringContaining("already waiting") });
    expect(jobs()).toHaveLength(1);
  });

  it.each([
    ["the edition is not published", "in_review", null, []],
    ["it was already posted", "published", "2026-12-01T00:00:00Z", []],
    ["the queue cannot be read", "published", null, ["beacon_brief_queue:select"]],
    ["the setting cannot be read", "published", null, ["beacon_settings:select"]],
    ["the job cannot be written", "published", null, ["beacon_brief_queue:insert"]],
  ])("queues nothing when %s", async (_name, status, postedAt, fail) => {
    article({ status });
    edition({ discord_posted_at: postedAt });
    state.fail = fail;
    expect((await post()).ok).toBe(false);
    expect(jobs()).toEqual([]);
  });

  it.each([
    ["the edition switch", 0],
    ["the Beacon Brief main switch", 1],
  ])("queues nothing while %s is off", async (_name, index) => {
    article({ status: "published" });
    edition();
    table("beacon_settings")[index].value = false;
    expect(await post()).toMatchObject({ ok: false, error: expect.stringContaining("switched off") });
    expect(jobs()).toEqual([]);
  });
});

describe("where a replaced draft is kept", () => {
  const apply = () => applyBackfill(fakeAdmin(), { editionId: "r", reviewedBy: "u" });
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    article({ id: LIVE, article_type: "brief", status: "published" });
    article({ id: "redo", article_type: "brief", origin: "brief_desk", status: "draft", metadata: { backfill_of: LIVE } });
    edition({ id: "r", article_id: "redo" });
    edition({ id: "l", article_id: LIVE, draft_payload: { v: 1 } });
  });

  it("goes on the edition row, not the public article", async () => {
    expect(await apply()).toMatchObject({ ok: true });
    expect(row("brief_editions", "l").pre_backfill_payload).toMatchObject({ draft_payload: { v: 1 } });
    expect(row("articles", LIVE).metadata).not.toHaveProperty("pre_backfill_payload");
  });

  it("keeps the first copy on a second backfill", async () => {
    row("brief_editions", "l").pre_backfill_payload = { draft_payload: { v: 0 } };
    await apply();
    expect(row("brief_editions", "l").pre_backfill_payload).toEqual({ draft_payload: { v: 0 } });
  });

  it("moves a copy still on the article", async () => {
    row("articles", LIVE).metadata = { pre_backfill_payload: { draft_payload: { v: 0 } } };
    await apply();
    expect(row("brief_editions", "l").pre_backfill_payload).toEqual({ draft_payload: { v: 0 } });
    expect(row("articles", LIVE).metadata).not.toHaveProperty("pre_backfill_payload");
  });
});
