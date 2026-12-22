import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const signOut = vi.fn();
const loadProfileBundle = vi.fn();
const LIVE = { status: "published", visibility: "public", hidden: false };

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signOut } }),
}));

vi.mock("@/lib/signal-profile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/signal-profile")>()),
  loadProfileBundle: (handle: string) => loadProfileBundle(handle),
}));

const ORIGIN = "https://ffbeacon.com";

function post(headers: Record<string, string>) {
  return POST(new NextRequest(`${ORIGIN}/auth/signout`, { method: "POST", headers }));
}

async function landingFrom(path: string) {
  const response = await post({ origin: ORIGIN, referer: `${ORIGIN}${path}` });
  return response.headers.get("location");
}

describe("POST /auth/signout", () => {
  beforeEach(() => {
    signOut.mockReset().mockResolvedValue({ error: null });
    loadProfileBundle.mockReset().mockResolvedValue({ signal: LIVE });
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
    expect(signOut.mock.calls).toEqual([[]]);
  });

  it("expires the auth cookies itself when signing out fails, without a second call", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signOut.mockResolvedValue({ error: { status: 500 } });
    const response = await post({
      origin: ORIGIN,
      cookie: "sb-ref-auth-token.0=x; sb-ref-auth-token.1=y; theme=night",
    });
    expect(signOut.mock.calls).toEqual([[]]);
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

  it("returns to a live Signal profile", async () => {
    expect(await landingFrom("/some_handle")).toBe(`${ORIGIN}/some_handle`);
    expect(loadProfileBundle).toHaveBeenCalledWith("some_handle");
  });

  it("goes home from a profile that only its owner can see", async () => {
    for (const signal of [
      { ...LIVE, status: "draft" },
      { ...LIVE, visibility: "private" },
      { ...LIVE, hidden: true },
      null,
    ]) {
      loadProfileBundle.mockResolvedValueOnce({ signal });
      expect(await landingFrom("/some_handle"), JSON.stringify(signal)).toBe(`${ORIGIN}/`);
    }
  });

  it("goes home when the profile read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loadProfileBundle.mockRejectedValueOnce(new Error("down"));
    expect(await landingFrom("/some_handle")).toBe(`${ORIGIN}/`);
  });

  it("reads no profile for a page that is not a handle", async () => {
    for (const path of [
      "/about",
      "/rankings?pos=qb",
      "/editorial-policy",
      "/players/some_handle",
    ]) {
      expect(await landingFrom(path)).toBe(`${ORIGIN}${path}`);
    }
    expect(loadProfileBundle).not.toHaveBeenCalled();
  });
});
