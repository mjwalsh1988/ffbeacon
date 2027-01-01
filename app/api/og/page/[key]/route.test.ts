/** The mock draft card follows its switch, and no cache keeps it after. */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: true, broken: false }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => h.on && !h.broken,
  requireMockDraftSettings: async () => {
    if (h.broken) throw new Error("settings read failed");
    return { feature: { enabled: h.on } };
  },
}));
vi.mock("@/lib/og/picture-request", async (original) => ({
  ...(await original<object>()),
  refuseOverPictureLimit: async () => null,
}));
vi.mock("@/lib/og/headline-card", () => ({
  renderHeadlineCard: (card: unknown, cache = "the usual") =>
    new Response(JSON.stringify(card), { headers: { "Cache-Control": cache } }),
}));

const { GET } = await import("./route");
const get = (key: string) =>
  GET(new Request(`http://test/api/og/page/${key}`), { params: Promise.resolve({ key }) });

beforeEach(() => {
  h.on = true;
  h.broken = false;
});

it("asks to be tried again when the switch cannot be read, and nothing keeps that", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.broken = true;
  const response = await get("mock-draft");
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect((await get("home")).status).toBe(200);
});

it("draws the mock draft card while on, for no cache to keep", async () => {
  const response = await get("mock-draft");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  expect(await response.text()).toContain("Works with screen readers");
});

it("is not found while off, and leaves every other card alone", async () => {
  h.on = false;
  expect((await get("mock-draft")).status).toBe(404);
  const home = await get("home");
  expect(home.status).toBe(200);
  expect(home.headers.get("cache-control")).toBe("the usual");
});
