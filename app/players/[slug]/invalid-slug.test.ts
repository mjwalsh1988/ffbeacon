/** A slug the database rejects as text is a miss; any other failure throws. */
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ code: "22021" }));

vi.mock("@/lib/supabase/server", () => {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) query[name] = () => query;
  query.maybeSingle = async () => ({ data: null, error: { code: h.code, message: "bad" } });
  return {
    createClient: async () => ({ from: () => query }),
    createAdminClient: () => ({}),
    createCachedReadClient: () => ({}),
  };
});

const { generateMetadata } = await import("./page");

const meta = () =>
  generateMetadata({
    params: Promise.resolve({ slug: "a%00" }),
    searchParams: Promise.resolve({}),
  });

describe("player metadata", () => {
  it("answers not found for a rejected slug and throws for an outage", async () => {
    await expect(meta()).resolves.toEqual({ title: "Player not found" });
    h.code = "57014";
    await expect(meta()).rejects.toThrow("bad");
  });
});
