import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("the permanent redirects", () => {
  it("never sends an old address to an archived Brief article", async () => {
    // Every per-post article is archived, so an address like that hops again or
    // answers 404. The target is the Relay, or the hub when there is none.
    const redirects = await nextConfig.redirects!();
    const toArticles = redirects.filter((r) => /^\/brief\/(?!relay\/)[^/:]+$/.test(r.destination));
    expect(toArticles).toEqual([]);
  });

  it("has no redirect that lands on another redirect", async () => {
    const redirects = await nextConfig.redirects!();
    const sources = new Set(redirects.map((r) => r.source));
    expect(redirects.filter((r) => sources.has(r.destination))).toEqual([]);
  });
});
