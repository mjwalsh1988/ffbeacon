import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { loadVoteTotal } from "./vote-total";

type Reply = { count?: number | null; data?: unknown; error: { message: string } | null };

function client(site: Reply, discord: Reply) {
  const from = vi.fn((table: string) => {
    if (table === "would_you_rather_votes") return { select: () => Promise.resolve(site) };
    const chain = {
      select: () => chain,
      or: () => chain,
      order: () => chain,
      range: () => Promise.resolve(discord),
    };
    return chain;
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from } as any;
}

const polled = { data: [{ discord_votes_a: 3, discord_votes_b: 2 }], error: null };

describe("loadVoteTotal", () => {
  beforeEach(() => {
    bustMemo("");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("adds site and Discord votes and reads them once", async () => {
    const admin = client({ count: 10, error: null }, polled);
    expect(await loadVoteTotal(admin)).toBe(15);
    expect(await loadVoteTotal(admin)).toBe(15);
    expect(admin.from).toHaveBeenCalledTimes(2);
  });

  it("does not cache a failed Discord read", async () => {
    const failed = { data: null, error: { message: "boom" } };
    expect(await loadVoteTotal(client({ count: 10, error: null }, failed))).toBe(10);
    expect(await loadVoteTotal(client({ count: 10, error: null }, polled))).toBe(15);
  });

  it("answers null, never zero, when the site count fails", async () => {
    expect(await loadVoteTotal(client({ count: null, error: { message: "boom" } }, polled))).toBeNull();
  });
});
