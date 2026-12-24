import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

import { hashClientIp, resolveRateLimitActorKey } from "@/lib/rate-limit-actor";

afterEach(() => vi.unstubAllEnvs());

const req = new Request("https://ffbeacon.com/", { headers: { "x-real-ip": "203.0.113.7" } });
const sha = (input: string) => createHash("sha256").update(input).digest("hex");

describe("hashClientIp", () => {
  it("puts the purpose ahead of the salt and the address", () => {
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", "salt");
    expect(hashClientIp(req, "client-error")).toBe(sha("client-error:salt:203.0.113.7"));
  });

  it("matches nothing the account limits hash, which are unchanged", async () => {
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", "salt");
    const actor = await resolveRateLimitActorKey(req);
    expect(actor).toBe(`ip:${sha("salt:203.0.113.7")}`);
    expect(actor).not.toContain(hashClientIp(req, "client-error"));
  });
});
