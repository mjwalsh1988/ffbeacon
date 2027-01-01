import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ requireAdmin: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: h.requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/mock-draft/server/admin-rooms", () => ({ listRooms: h.list }));
vi.mock("./actions", () => ({ deleteMockDraftRoom: vi.fn() }));

const { default: RoomsPage } = await import("./page");

const show = async (page?: string) => renderToStaticMarkup(await RoomsPage({ searchParams: Promise.resolve({ page }) }));

beforeEach(() => {
  h.requireAdmin.mockReset().mockResolvedValue({ userId: "admin" });
  h.list.mockReset().mockResolvedValue({
    rooms: [
      {
        id: "r1",
        name: "Friday Mock",
        code: "abc123def4",
        ownerName: "Sam",
        status: "finished",
        createdAt: "2026-12-31T00:30:00+00:00",
        pickCount: 240,
      },
    ],
    total: 51,
    page: 2,
    totalPages: 2,
  });
});

describe("the mock draft rooms page", () => {
  it("lists the asked page with Eastern times under one h1", async () => {
    const html = await show("2");
    expect(h.list).toHaveBeenCalledWith({}, 2);
    expect(html.match(/<h[1-6]/g)).toEqual(["<h1", "<h2"]);
    expect(html).toContain("51 rooms, newest first.");
    expect(html).toContain("7:30 PM EST");
    expect(html).toContain('href="/admin/mock-draft"');
  });

  it("reads nothing when the admin check refuses", async () => {
    h.requireAdmin.mockRejectedValue(new Error("no"));
    await expect(show()).rejects.toThrow("no");
    expect(h.list).not.toHaveBeenCalled();
  });

  it("says when the rooms could not be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.list.mockRejectedValue(new Error("down"));
    const html = await show();
    expect(html).toContain("The rooms could not be read.");
    expect(html).not.toContain("There are no mock draft rooms.");
  });
});
