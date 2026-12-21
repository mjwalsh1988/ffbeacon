/**
 * The rate-limit actor key does not depend on the URL of the Request it is
 * handed. Callers wrap `headers()` in a Request with a made-up internal URL,
 * and different callers make up different ones, so two claims by the same
 * visitor must still land on the same key (cockpit spec Part 5, merge M3).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  user: null as { id: string } | null,
  throws: false,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        if (session.throws) throw new Error("session broken");
        return { data: { user: session.user } };
      },
    },
  }),
}));

import { resolveRateLimitActorKey } from "./rate-limit-actor";

function request(url: string, ip = "203.0.113.9") {
  return new Request(url, { headers: { "x-real-ip": ip } });
}

beforeEach(() => {
  session.user = null;
  session.throws = false;
});

describe("resolveRateLimitActorKey", () => {
  it("gives a guest the same key for two Requests that differ only in URL", async () => {
    const a = await resolveRateLimitActorKey(request("https://ffbeacon.internal/faab"));
    const b = await resolveRateLimitActorKey(request("https://ffbeacon.internal/faab_connect"));
    const c = await resolveRateLimitActorKey(request("https://elsewhere.example/a/b?c=d"));
    expect(a).toMatch(/^ip:[0-9a-f]{64}$/);
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("gives a guest a different key from a different trusted address", async () => {
    const a = await resolveRateLimitActorKey(request("https://ffbeacon.internal/faab"));
    const b = await resolveRateLimitActorKey(request("https://ffbeacon.internal/faab", "198.51.100.4"));
    expect(b).not.toBe(a);
  });

  it("gives a signed-in reader their account key whatever the URL or address", async () => {
    session.user = { id: "account-1" };
    expect(await resolveRateLimitActorKey(request("https://ffbeacon.internal/faab"))).toBe("user:account-1");
    expect(
      await resolveRateLimitActorKey(request("https://ffbeacon.internal/breakdown_connect", "198.51.100.4")),
    ).toBe("user:account-1");
  });

  it("falls back to the address key when the session cannot be read", async () => {
    const guest = await resolveRateLimitActorKey(request("https://ffbeacon.internal/faab"));
    session.throws = true;
    expect(await resolveRateLimitActorKey(request("https://ffbeacon.internal/other"))).toBe(guest);
  });
});
