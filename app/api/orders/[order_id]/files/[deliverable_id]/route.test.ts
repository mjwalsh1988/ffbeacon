/** Signed out goes to sign in, a failed read says so, and a foreign file is a 404. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  owner: "u1",
  readError: null as null | { message: string },
  signed: { signedUrl: "https://files.example/x" } as { signedUrl: string } | null,
  reads: 0,
  admin: false,
}));

vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => state.admin }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
  createAdminClient: () => ({
    from: (table: string) => {
      state.reads += 1;
      const chain: Record<string, unknown> = {};
      for (const name of ["select", "eq"]) chain[name] = () => chain;
      chain.maybeSingle = async () => ({
        data: state.readError
          ? null
          : table === "orders"
            ? { user_id: state.owner }
            : { kind: "attachment", storage_path: "p", status: "published", upload_state: "ready" },
        error: state.readError,
      });
      return chain;
    },
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: state.signed, error: state.signed ? null : { message: "down" } }),
      }),
    },
  }),
}));

const { GET } = await import("./route");

const ORDER = "11111111-1111-1111-1111-111111111111";
const get = () =>
  GET(new Request("https://ffbeacon.com/api/orders/x/files/y"), {
    params: Promise.resolve({ order_id: ORDER, deliverable_id: ORDER }),
  });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(state, {
    user: { id: "u1" },
    owner: "u1",
    readError: null,
    signed: { signedUrl: "https://files.example/x" },
    reads: 0,
    admin: false,
  });
});

describe("opening an order file", () => {
  it("sends a signed-out reader to sign in before reading anything", async () => {
    state.user = null;
    const res = await get();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      `https://ffbeacon.com/login?next=%2Fmy-beacon%2Forders%2F${ORDER}`,
    );
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(state.reads).toBe(0);
  });

  it("redirects the owner to the file", async () => {
    expect((await get()).headers.get("location")).toBe("https://files.example/x");
  });

  it("keeps the plain 404 for someone else's file", async () => {
    state.owner = "u2";
    expect((await get()).status).toBe(404);
  });

  it.each([
    ["the customer", false, "u1", `/my-beacon/orders/${ORDER}`],
    ["an admin who owns it", true, "u1", `/my-beacon/orders/${ORDER}`],
    ["an admin who does not", true, "u2", `/admin/orders/${ORDER}`],
  ])("links %s back to a page that loads", async (_name, admin, owner, href) => {
    Object.assign(state, { admin, owner, signed: null });
    expect(await (await get()).text()).toContain(`href="${href}"`);
  });

  it.each([
    ["a failed read", () => (state.readError = { message: "down" })],
    ["no link from storage", () => (state.signed = null)],
  ])("answers %s with a readable 503 page", async (_name, fail) => {
    fail();
    const res = await get();
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("<h1>The file could not be opened</h1>");
  });
});
