import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CACHE_TAGS } from "@/lib/cache-tags";

/** Uses the real recordCronRun, so the ledger rows are the ones a live run writes. */

const build = vi.hoisted(() => vi.fn());
const revalidateTag = vi.hoisted(() => vi.fn());
const writes = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-alerts", () => ({
  ALERT_MARKER_KEY: "alertEmailedAt",
  maybeAlertCronFailure: async () => null,
}));
vi.mock("@/lib/build-beacon-projections", () => ({ runBuildBeaconProjections: build }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => {
    const write = async (row: Record<string, unknown>) => {
      writes.push(row);
      return { data: null, error: null };
    };
    return { from: () => ({ insert: write, upsert: write }) };
  },
}));

import { GET, maxDuration } from "./route";

const call = () => GET(new Request("http://localhost/api/cron/build-beacon-projections"));
const statuses = () => writes.map((w) => w.status);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  build.mockReset();
  revalidateTag.mockClear();
  writes.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("build-beacon-projections cron", () => {
  it("records a build that never settles as an error at 285 seconds", async () => {
    build.mockReturnValue(new Promise(() => {}));
    const run = call();
    await vi.advanceTimersByTimeAsync(284_999);
    expect(statuses()).toEqual(["running"]);

    await vi.advanceTimersByTimeAsync(1);
    const res = await run;
    expect(res.status).toBe(500);
    expect(statuses()).toEqual(["running", "error"]);
    expect(String(writes[1].error)).toContain("285s time budget");
    expect(285).toBeLessThan(maxDuration);
    expect(revalidateTag).toHaveBeenCalledWith(CACHE_TAGS.playerProjections);
  });

  it("does not change the error row when a cut build finishes later", async () => {
    let finish: (value: unknown) => void = () => {};
    build.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const run = call();
    await vi.advanceTimersByTimeAsync(285_000);
    await run;
    finish({ skipped: false });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(statuses()).toEqual(["running", "error"]);
  });

  it("clears the page caches when the build fails partway", async () => {
    build.mockRejectedValue(new Error("write failed"));
    expect((await call()).status).toBe(500);
    expect(statuses()).toEqual(["running", "error"]);
    expect(revalidateTag).toHaveBeenCalledWith(CACHE_TAGS.playerProjections);
  });

  it("clears the caches after a build and leaves them after a skipped one", async () => {
    build.mockResolvedValue({ skipped: false });
    expect((await call()).status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledTimes(1);

    revalidateTag.mockClear();
    build.mockResolvedValue({ skipped: true, reason: "no rows" });
    expect((await call()).status).toBe(200);
    expect(statuses()).toEqual(["running", "success", "running", "skipped"]);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
