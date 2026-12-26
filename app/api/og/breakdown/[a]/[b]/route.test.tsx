/** What the comparison share image answers, and how long it may be kept, when a read fails. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({ lookup: (): unknown => null, extrasRead: null as string | null }));

vi.mock("server-only", () => ({}));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: ReactElement, init: ResponseInit) {
      return new Response(renderToStaticMarkup(element), init);
    }
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({ rpc: async () => ({ data: true, error: null }) }),
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "k" }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/beacon-breakdown", () => ({
  EMPTY_EXTRAS: {},
  loadBreakdownPair: async () => m.lookup(),
  mergeMarket: () => ({}),
  assembleBreakdown: () => null,
}));
vi.mock("@/lib/breakdown/load-extras", () => ({
  loadBreakdownExtras: async (
    _db: unknown,
    _subjects: unknown,
    _context: unknown,
    _settings: unknown,
    onReadFailed: (read: string) => void,
  ) => {
    if (m.extrasRead) onReadFailed(m.extrasRead);
    return new Map();
  },
}));

const { GET } = await import("./route");

const get = () =>
  GET(new Request("https://ffbeacon.test/api/og/breakdown/a/b"), {
    params: Promise.resolve({ a: "a", b: "b" }),
  });
const found = (failedReads: string[]) => () => ({
  ok: true,
  failedReads,
  result: { a: { id: "a" }, b: { id: "b" }, context: {} },
});

beforeEach(() => {
  m.extrasRead = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a failed read", () => {
  it.each([
    ["a figure read", () => (m.lookup = found(["trends"]))],
    [
      "an extras read",
      () => {
        m.lookup = found([]);
        m.extrasRead = "projections";
      },
    ],
    [
      "a thrown load",
      () =>
        (m.lookup = () => {
          throw new Error("down");
        }),
    ],
  ])("is said, and never kept, after %s", async (_name, arrange) => {
    arrange();
    const res = await get();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain("Comparison unavailable");
  });

  it("leaves a player who is not found on the short cache", async () => {
    m.lookup = () => ({ ok: false, missing: ["a"] });
    const res = await get();
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=300");
  });
});
