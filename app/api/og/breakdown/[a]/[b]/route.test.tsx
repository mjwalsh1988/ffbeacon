/** What the comparison share image answers, and how long it may be kept, when a read fails. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({
  lookup: (): unknown => null,
  extrasRead: null as string | null,
  extras: new Map<string, unknown>(),
  result: null as unknown,
  pairOptions: null as unknown,
}));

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
vi.mock("@/lib/og/share-picture-settings", () => ({
  sharePictureSettings: async (_db: unknown, url: URL) => ({
    formatSlug: url.searchParams.get("format") ?? "site-format",
    sourceSlug: url.searchParams.get("source") ?? "site-source",
  }),
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "k" }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/beacon-breakdown", () => ({
  EMPTY_EXTRAS: {},
  loadBreakdownPair: async (_db: unknown, _a: string, _b: string, options: unknown) => {
    m.pairOptions = options;
    return m.lookup();
  },
  mergeMarket: (_player: unknown, extras: unknown) => extras,
  assembleBreakdown: () => m.result,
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
    return m.extras;
  },
}));

const { GET } = await import("./route");

const get = (query = "") =>
  GET(new Request(`https://ffbeacon.test/api/og/breakdown/a/b${query}`), {
    params: Promise.resolve({ a: "a", b: "b" }),
  });
const found = (failedReads: string[]) => () => ({
  ok: true,
  failedReads,
  result: { a: { id: "a" }, b: { id: "b" }, context: {} },
});

beforeEach(() => {
  m.extrasRead = null;
  m.extras = new Map();
  m.result = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("an address that names no format or source", () => {
  it("loads the comparison with the site defaults", async () => {
    m.lookup = () => ({ ok: false, missing: ["a"] });
    await get();
    expect(m.pairOptions).toMatchObject({
      formatParam: "site-format",
      sourceParam: "site-source",
    });
  });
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

describe("a status that is not confirmed", () => {
  const side = (id: string, name: string, injuryStatus: string | null) => ({
    id,
    name,
    injuryStatus,
    position: "RB",
    team: "ATL",
    sleeperId: null,
  });
  const draw = async (query: string, pending: boolean) => {
    const a = side("a", "Harold Fannin Jr.", "Out");
    const b = side("b", "Josh Jacobs", null);
    m.lookup = () => ({ ok: true, failedReads: [], result: { a, b, context: {} } });
    m.result = {
      a,
      b,
      edge: { leader: "even", label: "Toss-Up", aPct: 50, bPct: 50, contributions: [], metricsUsed: 5 },
    };
    if (pending) m.extras = new Map([["a", { projection: { ifActive: { nextWeek: { week: 17 } } } }]]);
    return (await get(query)).text();
  };

  it("is said on the This week card only", async () => {
    const sentence = "Fannin is listed Out and not confirmed for Week 17; this assumes Fannin plays.";
    expect(await draw("?lens=this-week", true)).toContain(sentence);
    expect(await draw("?lens=win-now", true)).not.toContain("not confirmed");
    m.extras = new Map();
    expect(await draw("?lens=this-week", false)).not.toContain("not confirmed");
  });
});
