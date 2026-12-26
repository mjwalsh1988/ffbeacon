/**
 * The retrying fetch over Next's own request memory, which is what the global
 * fetch is on the site. A plain stub hides two things: a repeated read is
 * handed the remembered answer, and cancelling a remembered body never ends.
 */
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createRetryingFetch } from "./retrying-fetch";
import { withRetry } from "./retry";

const require = createRequire(import.meta.url);
const React = require("react") as { cache: unknown };
const realCache = React.cache;
// Outside a server render React remembers nothing. This stands for one render.
React.cache = (create: (key: string) => unknown) => {
  const seen = new Map<string, unknown>();
  return (key: string) => {
    if (!seen.has(key)) seen.set(key, create(key));
    return seen.get(key);
  };
};
const { createDedupeFetch } = require("next/dist/server/lib/dedupe-fetch") as {
  createDedupeFetch: (base: typeof fetch) => typeof fetch;
};
afterAll(() => {
  React.cache = realCache;
});

const URL_ = "https://db.test/rest/v1/leagues";
const answer = (status: number) => new Response("[]", { status });
const dropped = () => Promise.reject(new TypeError("fetch failed"));

/** The network gives `first` once and a good answer from then on. */
function site(first: () => Promise<Response>) {
  const network = vi.fn().mockImplementation(async () => answer(200));
  network.mockImplementationOnce(first);
  return { network, next: createDedupeFetch(network as never) };
}

describe("over Next's request memory", () => {
  it("is a memory: the same read twice is one request", async () => {
    const { network, next } = site(dropped);
    await expect(next(URL_, {})).rejects.toThrow("fetch failed");
    await expect(next(URL_, {})).rejects.toThrow("fetch failed");
    expect(network).toHaveBeenCalledTimes(1);
  });

  for (const [name, first] of [
    ["a dropped connection", dropped],
    ["a 502", async () => answer(502)],
    ["a 503", async () => answer(503)],
  ] as const) {
    it(`recovers from ${name} on the second request`, async () => {
      const { network, next } = site(first);
      const db = createClient("https://db.test", "key", {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: createRetryingFetch(next, [1, 1], 1000) },
      });
      const { error } = await db.from("leagues").select("id");
      expect(error).toBeNull();
      expect(network).toHaveBeenCalledTimes(2);
      // Only the later try carries the header, so good reads still share one.
      const sent = network.mock.calls.map(([, init]) => new Headers(init?.headers));
      expect(sent[0].has("X-Retry-Count")).toBe(false);
      expect(sent[1].get("X-Retry-Count")).toBe("1");
    });
  }

  it("names the status when a count keeps failing", async () => {
    const network = vi.fn().mockImplementation(async () => new Response(null, { status: 502 }));
    const db = createClient("https://db.test", "key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createRetryingFetch(createDedupeFetch(network as never), [1, 1], 1000) },
    });
    const { error, count } = await db.from("leagues").select("id", { count: "exact", head: true });
    expect(error?.message).toContain("The database answered 502.");
    expect(count).toBeNull();
  });

  it("does not multiply its tries with the database client's", async () => {
    const network = vi.fn().mockImplementation(async () => answer(503));
    const db = createClient("https://db.test", "key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createRetryingFetch(createDedupeFetch(network as never), [1, 1], 1000) },
    });
    const { error } = await db.from("leagues").select("id");
    expect(error).not.toBeNull();
    expect(network).toHaveBeenCalledTimes(3);
  });

  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    it(`sends a ${method} once`, async () => {
      const { network, next } = site(async () => answer(503));
      const res = await createRetryingFetch(next, [1, 1], 1000)(URL_, { method });
      expect(res.status).toBe(503);
      expect(network).toHaveBeenCalledTimes(1);
    });
  }

  it("sends an rpc once", async () => {
    const { network, next } = site(async () => answer(503));
    const db = createClient("https://db.test", "key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createRetryingFetch(next, [1, 1], 1000) },
    });
    const { error } = await db.rpc("anything" as never);
    expect(error).not.toBeNull();
    expect(network).toHaveBeenCalledTimes(1);
  });

  it("holds one deadline over a failed try and a silent one", async () => {
    const network = vi.fn().mockImplementation(() => new Promise<Response>(() => {}));
    network.mockImplementationOnce(dropped);
    const read = createRetryingFetch(createDedupeFetch(network as never), [1, 1], 40);
    await expect(read(URL_, {})).rejects.toMatchObject({ name: "AbortError" });
    expect(network).toHaveBeenCalledTimes(2);
  });

  it("still stops for the caller's own signal", async () => {
    const controller = new AbortController();
    const network = vi.fn().mockImplementation(
      (_: unknown, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const read = createRetryingFetch(createDedupeFetch(network as never), [1, 1], 1000);
    const done = read(URL_, { signal: controller.signal });
    controller.abort(new Error("left the page"));
    await expect(done).rejects.toThrow("left the page");
    expect(network).toHaveBeenCalledTimes(1);
  });
});

describe("a read given up on for time", () => {
  it("is not waited out again by withRetry", async () => {
    const read = createRetryingFetch(() => new Promise<Response>(() => {}), [1], 10);
    const db = createClient("https://db.test", "key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: read },
    });
    const work = vi.fn(async () => {
      const { error } = await db.from("leagues").select("id");
      if (error) throw new Error(error.message);
    });
    await expect(withRetry(work)).rejects.toThrow("did not answer in time");
    expect(work).toHaveBeenCalledTimes(1);
  });
});
