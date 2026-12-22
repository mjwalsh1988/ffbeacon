import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ state: "suspended" as "suspended" | "active" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: m.state, userId: "u1" }),
}));

const { generateMetadata } = await import("./layout");

describe("My Beacon tab titles", () => {
  it("says the account is suspended in place of every child page's title", async () => {
    m.state = "suspended";
    expect((await generateMetadata()).title).toEqual({
      template: "Account suspended",
      default: "Account suspended",
    });
  });

  it("leaves an active account's titles as they were", async () => {
    m.state = "active";
    expect((await generateMetadata()).title).toEqual({
      template: "%s | My Beacon",
      default: "My Beacon",
    });
  });
});

describe("My Beacon tab titles outside the template", () => {
  it("says it on the dashboard too, which the template does not reach", async () => {
    const dashboard = await import("./page");
    m.state = "suspended";
    expect((await dashboard.generateMetadata()).title).toEqual({ absolute: "Account suspended" });
    m.state = "active";
    expect((await dashboard.generateMetadata()).title).toBe("Dashboard");
  });

  it("leaves the open orders pages their own titles", async () => {
    const list = await import("./orders/page");
    const one = await import("./orders/[order_id]/page");
    expect(list.metadata.title).toEqual({ absolute: "Orders | My Beacon" });
    expect(one.metadata.title).toEqual({ absolute: "Order | My Beacon" });
  });
});
