import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  insert: vi.fn(),
  claim: vi.fn(async (_params: unknown) => true),
  email: vi.fn(async (_admin: unknown, _report: unknown) => true),
  limit: vi.fn(async (_admin: unknown) => {}),
  suspended: vi.fn(async (): Promise<unknown> => null),
  failInsert: false,
  later: [] as Array<() => Promise<unknown>>,
}));

vi.mock("next/server", () => ({
  after: (task: () => Promise<unknown>) => h.later.push(task),
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: h.claim }));
vi.mock("@/lib/rate-limit-actor", () => ({ hashClientIp: () => "hashed" }));
vi.mock("@/lib/client-errors/alert", () => ({
  maybeEmailClientError: h.email,
  sendDailyLimitNotice: h.limit,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: h.suspended }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: (row: unknown) => {
        h.insert(row);
        return {
          select: () => ({
            single: async () =>
              h.failInsert
                ? { data: null, error: { message: "down" } }
                : { data: { id: "r1", created_at: "2026-12-24T12:00:00Z" }, error: null },
          }),
        };
      },
    }),
  }),
}));

import { POST } from "./route";

const good = {
  kind: "error",
  message: "Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]=",
  stack: "Error\n at a (https://ffbeacon.com/a.js?dpl=secret:1:2)",
  path: "/my-beacon/orders/abc",
  extension: { detected: false, ids: [] },
  htmlTags: [],
  bodyTags: [],
  foreignScripts: 1,
  viewportWidth: 390,
  msSinceStart: 900,
};

const rebuilt = {
  where: ["main", "article.sheet"],
  server: ["section.old"],
  browser: ["section.new"],
  difference: { path: ["section.new"], server: "none", browser: "li.min-h-[44px]" },
};

async function post(body: unknown, headers: Record<string, string> = {}) {
  const res = await POST(
    new Request("https://ffbeacon.com/api/client-errors", {
      method: "POST",
      headers: { origin: "https://ffbeacon.com", "user-agent": "test", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  for (const task of h.later.splice(0)) await task();
  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
}

beforeEach(() => {
  h.insert.mockClear();
  h.email.mockClear();
  h.limit.mockClear();
  h.failInsert = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.claim.mockReset();
  h.claim.mockResolvedValue(true);
});

describe("POST /api/client-errors", () => {
  it("stores a valid report, emails it and never stores a query string", async () => {
    await post(good, { "sec-fetch-site": "same-origin" });
    expect(h.insert).toHaveBeenCalledTimes(1);
    const row = h.insert.mock.calls[0][0];
    expect(row).toMatchObject({ kind: "hydration", path: good.path, ip_hash: "hashed", noise: null });
    expect(row.details.stack).not.toContain("secret");
    expect(row.message).toContain("args[]=HTML");
    expect(Object.keys(row)).not.toContain("user_id");
    expect(h.email).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["oversized", { ...good, stack: "x".repeat(13_000) }],
    ["over a field cap", { ...good, message: "x".repeat(501) }],
    ["not JSON", "nope"],
    ["wrong shape", { ...good, viewportWidth: "390" }],
    ["an extra key", { ...good, email: "a@b.co" }],
    ["an extra nested key", { ...good, extension: { detected: false, ids: [], x: 1 } }],
    ["a query string in the path", { ...good, path: "/a?token=1" }],
    ["page text in the rebuilt part", { ...good, rebuilt: { ...rebuilt, server: ["p Hello Sam"] } }],
    ["an extra key in the rebuilt part", { ...good, rebuilt: { ...rebuilt, html: "<p>" } }],
    ["too many rebuilt elements", { ...good, rebuilt: { ...rebuilt, browser: Array(9).fill("p") } }],
    ["an overlong rebuilt element", { ...good, rebuilt: { ...rebuilt, where: ["p".repeat(81)] } }],
  ])("drops %s", async (_name, body) => {
    await post(body);
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("stores and emails the rebuilt part of a hydration error", async () => {
    await post({ ...good, rebuilt, translated: true });
    expect(h.insert.mock.calls[0][0].details).toMatchObject({ rebuilt, translated: true });
    expect(h.email.mock.calls[0][1]).toMatchObject({ rebuilt, translated: true });
  });

  it("takes a report from an earlier deploy, which sends neither new field", async () => {
    await post(good);
    expect(h.insert.mock.calls[0][0].details).toMatchObject({ rebuilt: null, translated: false });
  });

  it("keeps no rebuilt part for an error that is not a hydration error", async () => {
    await post({ ...good, message: "Boom", rebuilt });
    expect(h.insert.mock.calls[0][0].details.rebuilt).toBeNull();
    expect(h.email.mock.calls[0][1]).toMatchObject({ rebuilt: null });
  });

  it.each([
    ["another origin", { origin: "https://evil.example" }],
    ["a cross-site fetch", { "sec-fetch-site": "cross-site" }],
  ])("drops %s", async (_name, headers) => {
    await post(good, headers);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("drops a rate limited caller", async () => {
    h.claim.mockResolvedValue(false);
    await post(good);
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.claim.mock.calls[0][0]).toMatchObject({ bucket: "client-errors", sharedKey: "ip:hashed" });
  });

  it("stores noise with its flag and does not email it", async () => {
    await post({ ...good, message: "Script error.", stack: "" });
    expect(h.insert.mock.calls[0][0]).toMatchObject({ noise: "script_error" });
    expect(h.email).not.toHaveBeenCalled();
  });

  const buckets = () => h.claim.mock.calls.map((call) => (call[0] as { bucket: string }).bucket);
  const refuse = (bucket: string) =>
    h.claim.mockImplementation(async (p) => (p as { bucket: string }).bucket !== bucket);

  it("spends a network's short and daily slots, then the site-wide one", async () => {
    await post(good);
    expect(buckets()).toEqual(["client-errors", "client-errors-day", "client-errors-all"]);
    expect(h.claim.mock.calls[1][0]).toMatchObject({ sharedKey: "ip:hashed", max: 30 });
  });

  it("drops a network past its daily cap without touching the site-wide one", async () => {
    refuse("client-errors-day");
    await post(good);
    expect(h.insert).not.toHaveBeenCalled();
    expect(buckets()).not.toContain("client-errors-all");
  });

  it("says once that the site-wide cap refused a report", async () => {
    refuse("client-errors-all");
    await post(good);
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.limit).toHaveBeenCalledTimes(1);
  });

  it("counts noise against a site-wide budget of its own", async () => {
    refuse("client-errors-noise");
    await post({ ...good, message: "Script error.", stack: "" });
    expect(buckets()).toContain("client-errors-noise");
    expect(buckets()).not.toContain("client-errors-all");
    expect(h.limit).not.toHaveBeenCalled();
  });

  it("accepts a good Referer when there is no Origin, and refuses neither", async () => {
    const send = async (headers: Record<string, string>) =>
      POST(
        new Request("https://ffbeacon.com/api/client-errors", {
          method: "POST",
          headers,
          body: JSON.stringify(good),
        }),
      );
    await send({});
    expect(h.insert).not.toHaveBeenCalled();
    await send({ referer: "https://ffbeacon.com/a" });
    expect(h.insert).toHaveBeenCalledTimes(1);
    h.later.splice(0);
  });

  it("answers 204 and emails nothing when the insert fails", async () => {
    h.failInsert = true;
    await post(good);
    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.email).not.toHaveBeenCalled();
  });

  it("records nothing for a suspended session", async () => {
    h.suspended.mockResolvedValueOnce({ status: 403 });
    await post(good);
    expect(h.claim).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("tells the email when the whole stack is another host's", async () => {
    await post({ ...good, stack: "at a (https://cdn.example/x.js:1:2)" });
    expect(h.email.mock.calls[0][1]).toMatchObject({ outsideScript: true, ipHash: "hashed" });
  });
});
