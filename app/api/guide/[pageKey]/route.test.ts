import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getContent: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/guide/queries", () => ({ getPublishedGuideContent: mocks.getContent }));

import { GET } from "./route";

const EMPTY = { page: null, questions: [], terms: [] };
const CONTENT = { page: { pageKey: "rankings" }, questions: [], terms: [] };

async function get(pageKey: string) {
  const res = await GET(new Request("https://example.test/api/guide/" + pageKey), {
    params: Promise.resolve({ pageKey }),
  });
  return res.json();
}

describe("GET /api/guide/[pageKey]", () => {
  beforeEach(() => {
    mocks.getContent.mockReset().mockResolvedValue(CONTENT);
  });

  it("returns the loader's content for a normal key", async () => {
    expect(await get("rankings")).toEqual(CONTENT);
    expect(mocks.getContent).toHaveBeenCalledWith({}, "rankings");
  });

  it("returns the empty payload when the loader has nothing", async () => {
    mocks.getContent.mockResolvedValue(null);
    expect(await get("rankings")).toEqual(EMPTY);
  });

  it.each(["Bad_Key", "a".repeat(61)])("never loads for the malformed key %s", async (key) => {
    expect(await get(key)).toEqual(EMPTY);
    expect(mocks.getContent).not.toHaveBeenCalled();
  });
});
