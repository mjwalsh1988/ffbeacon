import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enabled: vi.fn(),
  getContent: vi.fn(),
}));

vi.mock("@/lib/beam/enabled", () => ({ isBeamEnabled: mocks.enabled }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/guide/queries", () => ({ getPublishedGuideContent: mocks.getContent }));

import { GET } from "./route";

const EMPTY = { page: null, questions: [], terms: [] };
const CONTENT = { page: { pageKey: "x" }, questions: [], terms: [] };

async function get(pageKey: string) {
  const res = await GET(new Request("https://example.test/api/guide/" + pageKey), {
    params: Promise.resolve({ pageKey }),
  });
  return res.json();
}

describe("GET /api/guide/[pageKey] and the Ask BEAM switch", () => {
  beforeEach(() => {
    mocks.enabled.mockReset().mockResolvedValue(false);
    mocks.getContent.mockReset().mockResolvedValue(CONTENT);
  });

  it("returns the empty payload for ask-beam when off", async () => {
    const res = await GET(new Request("https://example.test/api/guide/ask-beam"), {
      params: Promise.resolve({ pageKey: "ask-beam" }),
    });
    expect(await res.json()).toEqual(EMPTY);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.getContent).not.toHaveBeenCalled();
  });

  it("serves ask-beam when on", async () => {
    mocks.enabled.mockResolvedValue(true);
    expect(await get("ask-beam")).toEqual(CONTENT);
  });

  it("leaves other pages alone", async () => {
    expect(await get("rankings")).toEqual(CONTENT);
    expect(mocks.enabled).not.toHaveBeenCalled();
  });
});
