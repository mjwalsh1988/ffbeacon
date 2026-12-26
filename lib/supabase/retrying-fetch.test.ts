import { describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createRetryingFetch } from "./retrying-fetch";

const ok = () => new Response("[]", { status: 200 });
const bad = (status: number) => new Response("", { status });

describe("createRetryingFetch", () => {
  it("retries a read that threw and returns the later answer", async () => {
    const base = vi
      .fn()
      .mockRejectedValueOnce(new Error("fetch failed"))
      .mockRejectedValueOnce(new Error("socket closed"))
      .mockResolvedValueOnce(ok());
    const res = await createRetryingFetch(base, [1, 1, 1])("https://db.test/rest/v1/leagues");
    expect(res.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("retries a gateway error and gives up with the last answer", async () => {
    const base = vi.fn().mockImplementation(async () => bad(503));
    const res = await createRetryingFetch(base, [1, 1])("https://db.test/rest/v1/leagues");
    expect(res.status).toBe(503);
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("uses the global fetch in place at call time, not at import", async () => {
    const stub = vi.fn().mockResolvedValue(ok());
    vi.stubGlobal("fetch", stub);
    try {
      const res = await createRetryingFetch(undefined, [1])("https://db.test/rest/v1/leagues");
      expect(res.status).toBe(200);
      expect(stub).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("throws the last error once every try has failed", async () => {
    const base = vi.fn().mockRejectedValue(new Error("fetch failed"));
    await expect(createRetryingFetch(base, [1, 1])("https://db.test/x")).rejects.toThrow("fetch failed");
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("returns a 4xx at once: it is the database's real answer", async () => {
    const base = vi.fn().mockResolvedValue(bad(404));
    const res = await createRetryingFetch(base, [1, 1])("https://db.test/x");
    expect(res.status).toBe(404);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("never repeats a write", async () => {
    const base = vi.fn().mockRejectedValue(new Error("fetch failed"));
    await expect(
      createRetryingFetch(base, [1, 1])("https://db.test/x", { method: "POST", body: "{}" }),
    ).rejects.toThrow("fetch failed");
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("stops waiting when the request is aborted", async () => {
    const controller = new AbortController();
    const base = vi.fn().mockImplementation(async () => {
      controller.abort(new Error("gone"));
      throw new Error("fetch failed");
    });
    await expect(
      createRetryingFetch(base, [50])("https://db.test/x", { signal: controller.signal }),
    ).rejects.toThrow();
    expect(base).toHaveBeenCalledTimes(1);
  });
});

describe("createRetryingFetch with a read limit", () => {
  const stalled = () => vi.fn().mockImplementation(() => new Promise<Response>(() => {}));

  it("gives up on a read that never answers, as an abort the database client does not retry", async () => {
    const base = stalled();
    await expect(createRetryingFetch(base, [1, 1], 20)("https://db.test/x")).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(base).toHaveBeenCalledTimes(1);
    // No signal is added, so the framework can still share identical reads.
    expect(base.mock.calls[0][1]).toBeUndefined();
  });

  it("covers every try with one limit", async () => {
    const base = vi.fn().mockRejectedValue(new Error("fetch failed"));
    await expect(createRetryingFetch(base, [50, 50], 20)("https://db.test/x")).rejects.toMatchObject({
      name: "AbortError",
    });
    await new Promise((done) => setTimeout(done, 120));
    expect(base).toHaveBeenCalledTimes(1);
  });

  // The database client retries a thrown read, a 503 and a 520 by itself, and
  // each of its tries would start a new limit.
  for (const [name, answer] of [
    ["a refused connection", async () => Promise.reject(new TypeError("fetch failed"))],
    ["a 503", async () => bad(503)],
    ["a 520", async () => bad(520)],
  ] as const) {
    it(`is not started again by the database client after ${name}`, async () => {
      const base = vi.fn().mockImplementation(answer);
      const db = createClient("https://db.test", "key", {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: createRetryingFetch(base, [1, 1], 1000) },
      });
      const { data, error } = await db.from("leagues").select("id");
      expect(data).toBeNull();
      expect(error?.message).toContain("AbortError");
      expect(base).toHaveBeenCalledTimes(3);
    });
  }

  it("puts no limit on a write", async () => {
    const base = vi.fn().mockImplementation(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(ok()), 40)),
    );
    const res = await createRetryingFetch(base, [1], 5)("https://db.test/x", { method: "POST" });
    expect(res.status).toBe(200);
  });
});
