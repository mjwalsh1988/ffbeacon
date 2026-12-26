/**
 * The Articles screen: a Brief is never published or rewritten from it (audit
 * 72), and an edit does not move an article's publish date (audit 156).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { archiveBriefArticle, updateArticleContent } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";

const db = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  readError: null as { message: string } | null,
  update: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  bust: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin" }) }));
vi.mock("next/cache", () => ({ revalidatePath: db.revalidatePath, revalidateTag: db.revalidateTag }));
vi.mock("@/lib/memo-ttl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/memo-ttl")>()),
  bustMemo: db.bust,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: db.row, error: db.readError }) }),
      }),
      update: (values: unknown) => {
        db.update(values);
        const chain = {
          eq: () => chain,
          select: async () => ({ data: [{ id: ID }], error: null }),
          then: (done: (v: { error: null }) => unknown) => done({ error: null }),
        };
        return chain;
      },
    }),
  }),
}));

const FIELDS = {
  title: "Title",
  meta_description: "",
  tl_dr: "",
  content_md: "Body",
  status: "published",
};
const FIRST = "2026-09-01T12:00:00.000Z";
const row = (over: Record<string, unknown> = {}) => ({
  article_type: "news",
  status: "published",
  published_at: FIRST,
  slug: "a-story",
  ...over,
});
const written = () => db.update.mock.calls[0][0] as Record<string, unknown>;
const paths = () => db.revalidatePath.mock.calls.map(([p]) => p as string);

beforeEach(() => {
  vi.clearAllMocks();
  db.row = row();
  db.readError = null;
});

describe("updateArticleContent publish date", () => {
  it("keeps the date when a published article is saved, and refreshes its pages", async () => {
    expect(await updateArticleContent(ID, FIELDS)).toEqual({ ok: true });
    expect(written()).not.toHaveProperty("published_at");
    expect(db.revalidateTag).toHaveBeenCalledWith("brief-articles");
    expect(paths()).toEqual(
      expect.arrayContaining(["/brief", "/brief/editions", "/brief/a-story", "/brief/rss.xml"]),
    );
  });

  it.each(["draft", "archived"])("keeps the date when the article becomes %s", async (status) => {
    await updateArticleContent(ID, { ...FIELDS, status });
    expect(written()).not.toHaveProperty("published_at");
    expect(paths()).toContain("/brief/a-story");
  });

  it("keeps the first date when an archived article goes live again", async () => {
    db.row = row({ status: "archived" });
    await updateArticleContent(ID, FIELDS);
    expect(written()).not.toHaveProperty("published_at");
  });

  it("dates an article that goes live for the first time", async () => {
    db.row = row({ status: "draft", published_at: null });
    await updateArticleContent(ID, FIELDS);
    expect(written().published_at).toEqual(expect.any(String));
  });

  it("saves nothing when the article cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.readError = { message: "down" };
    expect((await updateArticleContent(ID, FIELDS)).ok).toBe(false);
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe("a Brief on the Articles screen", () => {
  it.each(["in_review", "rejected", "draft", "published", "archived"])(
    "is not saved or published when it is %s",
    async (status) => {
      db.row = row({ article_type: "brief", status });
      const res = await updateArticleContent(ID, FIELDS);
      expect(res).toEqual({
        ok: false,
        error: "This is a Brief, so nothing was saved. Edit and approve it on the Brief desk.",
      });
      expect(db.update).not.toHaveBeenCalled();
    },
  );

  it("can be archived when it is live, keeping its date", async () => {
    db.row = row({ article_type: "brief" });
    expect(await archiveBriefArticle(ID)).toEqual({ ok: true });
    expect(written()).toMatchObject({ status: "archived" });
    expect(written()).not.toHaveProperty("published_at");
    expect(paths()).toContain("/brief/a-story");
    expect(db.revalidateTag).toHaveBeenCalledWith("home");
    expect(db.revalidateTag).toHaveBeenCalledWith("brief-articles");
    expect(db.bust).toHaveBeenCalledWith("ref:brief:has-editions");
  });

  it.each([
    ["a Brief waiting for review", { article_type: "brief", status: "in_review" }],
    ["an article that is not a Brief", {}],
  ])("is not what archive accepts for %s", async (_name, over) => {
    db.row = row(over);
    expect((await archiveBriefArticle(ID)).ok).toBe(false);
    expect(db.update).not.toHaveBeenCalled();
  });
});
