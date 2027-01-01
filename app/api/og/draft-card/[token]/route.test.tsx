/** The public pictures: one kind of "no", nothing kept, and nothing private drawn. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cardData } from "@/lib/mock-draft/draft-card-fixtures";

const TOKEN = "0123456789abcdef".repeat(2);
const h = vi.hoisted(() => ({ read: vi.fn(), limit: vi.fn(), drawn: "", size: "" }));
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: React.ReactElement, options: { width: number; height: number; headers: Record<string, string> }) {
      super("png", { headers: options.headers });
      h.drawn = renderToStaticMarkup(element);
      h.size = `${options.width}x${options.height}`;
    }
  },
}));
vi.mock("@/lib/mock-draft/server/share-card", () => ({ SHARE_TOKEN: /^[0-9a-f]{32}$/, readPublicCard: h.read }));
vi.mock("@/lib/og/assets", async (original) => ({
  ...(await original<object>()),
  loadRemoteImages: async (urls: unknown[]) => urls.map(() => null),
}));
vi.mock("@/lib/og/picture-request", async (original) => ({
  ...(await original<object>()),
  refuseOverPictureLimit: h.limit,
}));

const wide = await import("./route");
const story = await import("./story/route");
const { PICTURE_DESCRIPTION_HEADER } = await import("@/lib/picture-description");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.read.mockReset().mockResolvedValue(cardData());
  h.limit.mockReset().mockResolvedValue(null);
  h.drawn = "";
});

describe.each([
  ["wide", wide.GET, "", "1200x630"],
  ["story", story.GET, "/story", "1080x1920"],
] as const)("the %s picture", (_name, GET, path, size) => {
  const get = (token = TOKEN, query = "") =>
    GET(new Request(`https://ffbeacon.com/api/og/draft-card/${token}${path}${query}`), {
      params: Promise.resolve({ token }),
    });

  it("draws the card, says it in words, and lets nothing keep a copy", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(h.size).toBe(size);
    for (const words of ["FOURTH AND LONG", "B+", "2nd of 4", "The Steal of the Draft", "Steal of my draft", "Ranked 44th", "Taken 121st", "Values from FF Beacon"]) {
      expect(h.drawn).toContain(words);
    }
    expect(decodeURIComponent(response.headers.get(PICTURE_DESCRIPTION_HEADER) ?? "")).toContain("Draft grade B plus, 2nd of 4.");
  });

  it("answers a wrong token and a dead card the same way, with no copy kept", async () => {
    const wrong = await get("nope");
    expect(h.read).not.toHaveBeenCalled();
    h.read.mockResolvedValue(null);
    const dead = await get();
    for (const response of [wrong, dead]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await response.text()).toBe("Not found");
    }
    expect(h.drawn).toBe("");
  });

  it("answers 503 for a failed read, never a 404 or an empty card", async () => {
    h.read.mockRejectedValue(new Error("down"));
    const response = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("has one address, and stops at the picture limit before it reads", async () => {
    expect((await get(TOKEN, "?x=1")).status).toBe(308);
    h.limit.mockResolvedValue(new Response("slow down", { status: 429 }));
    expect((await get()).status).toBe(429);
    expect(h.read).not.toHaveBeenCalled();
  });

  it("says in words what there is not", async () => {
    h.read.mockResolvedValue(cardData({ grades: null, awards: [{ id: "best-drafter", seat: 2, title: "The North Star Award", category: "c", metric: null }], steals: [] }));
    await get();
    expect(h.drawn).toContain("NO GRADE");
    expect(h.drawn).toContain("No steals in this draft");
    h.read.mockResolvedValue(cardData({ awards: null, steals: null }));
    await get();
    expect(h.drawn).toContain(size === "1200x630" ? "Quarter Back, Wide Out" : "Steals were not worked out for this draft");
    expect(h.drawn).toContain("No market value");
  });
});
