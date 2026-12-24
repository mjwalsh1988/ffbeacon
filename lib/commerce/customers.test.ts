import { beforeEach, describe, expect, it, vi } from "vitest";
import { lookupCustomers, lookupCustomersStrict, searchCustomers } from "./customers";

function fakeAdmin(identities: unknown[], prefs: unknown[]) {
  const rpc = vi.fn(async () => ({ data: identities, error: null }));
  const inFn = vi.fn(async () => ({ data: prefs, error: null }));
  const select = vi.fn(() => ({ in: inFn }));
  const from = vi.fn(() => ({ select }));
  return { admin: { rpc, from } as never, rpc, from };
}

describe("lookupCustomers", () => {
  it("feeds the display name hierarchy: metadata, then first and last, then email", async () => {
    const fake = fakeAdmin(
      [
        { user_id: "a", email: "a@example.com", meta_display_name: "Ace", created_at: "t" },
        { user_id: "b", email: "bea@example.com", meta_display_name: null, created_at: "t" },
        { user_id: "c", email: "cam@example.com", meta_display_name: null, created_at: "t" },
      ],
      [{ user_id: "b", first_name: "Bea", last_name: "Long" }],
    );
    const map = await lookupCustomers(fake.admin, ["a", "b", "c"]);
    expect(map.get("a")?.displayName).toBe("Ace");
    expect(map.get("b")?.displayName).toBe("Bea L.");
    expect(map.get("c")?.displayName).toBe("cam");
    expect(map.get("c")?.email).toBe("cam@example.com");
  });

  it("makes one RPC call and one preferences read for N ids", async () => {
    const fake = fakeAdmin([], []);
    await lookupCustomers(fake.admin, ["a", "b", "c", "a", null]);
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    expect(fake.rpc).toHaveBeenCalledWith("order_customer_identities", {
      p_user_ids: ["a", "b", "c"],
    });
    expect(fake.from).toHaveBeenCalledTimes(1);
  });

  it("makes no call at all for no ids", async () => {
    const fake = fakeAdmin([], []);
    expect((await lookupCustomers(fake.admin, [])).size).toBe(0);
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});

describe("a failed read", () => {
  const failing = (what: "identities" | "preferences") =>
    ({
      rpc: async () =>
        what === "identities"
          ? { data: null, error: { message: "timeout" } }
          : { data: [{ user_id: "a", email: "a@example.com" }], error: null },
      from: () => ({
        select: () => ({
          in: async () =>
            what === "preferences"
              ? { data: null, error: { message: "timeout" } }
              : { data: [], error: null },
        }),
      }),
    }) as never;

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("shows as a customer with no email on a page", async () => {
    expect((await lookupCustomers(failing("identities"), ["a"])).get("a")?.email).toBeNull();
  });

  it.each(["identities", "preferences"] as const)("throws from the strict lookup: %s", async (what) => {
    await expect(lookupCustomersStrict(failing(what), ["a"])).rejects.toThrow("lookup failed");
  });

  it("throws from a search, so it is never read as no customer", async () => {
    await expect(searchCustomers(failing("identities"), "exam")).rejects.toThrow("search failed");
  });
});

describe("lookupCustomersStrict", () => {
  it("answers like the other one when the reads work", async () => {
    const fake = fakeAdmin([{ user_id: "a", email: "a@example.com", created_at: "t" }], []);
    expect(await lookupCustomersStrict(fake.admin, ["a", null])).toEqual(
      await lookupCustomers(fake.admin, ["a"]),
    );
  });
});

describe("searchCustomers", () => {
  it("refuses a one-character search without calling", async () => {
    const fake = fakeAdmin([], []);
    expect(await searchCustomers(fake.admin, " a ")).toEqual([]);
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("maps the rows", async () => {
    const fake = fakeAdmin([{ user_id: "a", email: "a@example.com" }], []);
    expect(await searchCustomers(fake.admin, "exam")).toEqual([
      { userId: "a", email: "a@example.com" },
    ]);
  });
});
