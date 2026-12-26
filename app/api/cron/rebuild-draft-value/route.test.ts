import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ adp: vi.fn(), build: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: (_c: unknown, _n: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/draft-value/room-adp", () => ({ runBuildRoomAdp: m.adp }));
vi.mock("@/lib/draft-value/build", () => ({ runBuildDraftValue: m.build }));

import { GET } from "./route";

const run = async () => {
  const res = await GET(new Request("http://test/api/cron/rebuild-draft-value"));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  m.adp.mockResolvedValue({ ok: true });
  m.build.mockResolvedValue({
    formatsBuilt: 2,
    formatsSkipped: [{ slug: "a", reason: "no FF Beacon rankings" }],
  });
});

describe("rebuild-draft-value", () => {
  it("is clean when the only skips are normal ones", async () => {
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body.failedSteps).toEqual([]);
  });

  it("lists a failed room ADP stage and a broken format, with a 500", async () => {
    m.adp.mockRejectedValue(new Error("down"));
    m.build.mockResolvedValue({
      formatsBuilt: 1,
      formatsSkipped: [
        { slug: "a", reason: "no ADP market with enough coverage" },
        { slug: "b", reason: "timeout", failed: true },
      ],
    });
    const { status, body } = await run();
    expect(status).toBe(500);
    expect(body.failedSteps).toEqual(["roomAdp: down", "b: timeout"]);
  });
});
