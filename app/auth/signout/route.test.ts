import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const signOut = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signOut } }),
}));

const ORIGIN = "https://ffbeacon.com";

function post(headers: Record<string, string>) {
  return POST(new NextRequest(`${ORIGIN}/auth/signout`, { method: "POST", headers }));
}

describe("POST /auth/signout", () => {
  beforeEach(() => {
    signOut.mockReset().mockResolvedValue({ error: null });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refuses a cross-site request without signing out", async () => {
    const response = await post({ origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("sends a cross-site form post to the home page without signing out", async () => {
    const response = await post({ origin: "https://evil.example", accept: "text/html" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/`);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("returns the reader to the page they were on", async () => {
    const response = await post({ origin: ORIGIN, referer: `${ORIGIN}/leagues/123?week=2` });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/leagues/123?week=2`);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
  });

  it("expires the auth cookies itself when signing out fails, without a second call", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signOut.mockResolvedValue({ error: { status: 500 } });
    const response = await post({
      origin: ORIGIN,
      cookie: "sb-ref-auth-token.0=x; sb-ref-auth-token.1=y; theme=night",
    });
    expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/`);
    expect(response.cookies.getAll().map((c) => [c.name, c.value, c.maxAge])).toEqual([
      ["sb-ref-auth-token.0", "", 0],
      ["sb-ref-auth-token.1", "", 0],
    ]);
  });

  it("signs out a same-origin form post whose Origin is null or missing", async () => {
    const posts: Record<string, string>[] = [{ origin: "null" }, {}];
    for (const headers of posts) {
      signOut.mockClear();
      const response = await post({ ...headers, "sec-fetch-site": "same-origin" });
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(`${ORIGIN}/`);
      expect(signOut).toHaveBeenCalledTimes(1);
    }
  });

  it("refuses a null Origin that is not same-origin", async () => {
    for (const site of ["cross-site", "same-site", "none"]) {
      const response = await post({ origin: "null", "sec-fetch-site": site });
      expect(response.status, site).toBe(403);
    }
    expect((await post({ origin: "null" })).status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("does not let Sec-Fetch-Site override a mismatched Origin", async () => {
    const response = await post({
      origin: "https://evil.example",
      "sec-fetch-site": "same-origin",
    });
    expect(response.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });
});
