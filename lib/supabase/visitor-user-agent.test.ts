import { describe, expect, it, vi } from "vitest";
import { withVisitorUserAgent } from "./visitor-user-agent";

const BASE = "https://example.supabase.co";

function capture() {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}"));
}

const sentAgent = (base: ReturnType<typeof capture>) =>
  new Headers(base.mock.calls[0][1]?.headers).get("user-agent");

describe("withVisitorUserAgent", () => {
  it.each(["/auth/v1/token?grant_type=refresh_token", "/auth/v1/verify"])(
    "sends the visitor's browser name on %s and keeps the other headers",
    async (path) => {
      const base = capture();
      await withVisitorUserAgent(base, () => "Mozilla/5.0 test")(`${BASE}${path}`, {
        method: "POST",
        headers: { apikey: "k" },
      });
      expect(sentAgent(base)).toBe("Mozilla/5.0 test");
      expect(new Headers(base.mock.calls[0][1]?.headers).get("apikey")).toBe("k");
    },
  );

  it.each(["/rest/v1/user_preferences", "/rest/v1/rpc/token", "/auth/v1/user"])(
    "leaves %s untouched",
    async (path) => {
      const base = capture();
      const read = vi.fn(() => "Mozilla/5.0 test");
      const init = { headers: { apikey: "k" } };
      await withVisitorUserAgent(base, read)(`${BASE}${path}`, init);
      expect(base.mock.calls[0][1]).toBe(init);
      expect(read).not.toHaveBeenCalled();
    },
  );

  it.each(["bad\nname", "bad\0name", "name \u{1F600}"])(
    "sends the call unchanged for a value no header can hold (%j)",
    async (agent) => {
      const base = capture();
      const init = { method: "POST" };
      await withVisitorUserAgent(base, () => agent)(`${BASE}/auth/v1/token`, init);
      expect(base).toHaveBeenCalledTimes(1);
      expect(base.mock.calls[0][1]).toBe(init);
    },
  );

  it("cuts a very long value to 512 characters", async () => {
    const base = capture();
    await withVisitorUserAgent(base, () => "a".repeat(2000))(`${BASE}/auth/v1/token`);
    expect(sentAgent(base)).toHaveLength(512);
  });

  it("still makes the call when there is no browser name to read", async () => {
    for (const read of [
      () => null,
      () => {
        throw new Error("outside a request");
      },
    ]) {
      const base = capture();
      await withVisitorUserAgent(base, read)(`${BASE}/auth/v1/token`, { method: "POST" });
      expect(base).toHaveBeenCalledTimes(1);
      expect(sentAgent(base)).toBeNull();
    }
  });
});
