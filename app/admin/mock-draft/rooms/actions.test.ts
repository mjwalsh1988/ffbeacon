import { beforeEach, describe, expect, it, vi } from "vitest";

const ROOM = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({
  requireAdmin: vi.fn(async () => ({ userId: "session-admin" })),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: h.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc: h.rpc }) }));

const { deleteMockDraftRoom } = await import("./actions");

const REMOVED = {
  removed_name: "Friday Mock",
  removed_share_code: "abc123def4",
  removed_picks: 12,
  removed_seats: 10,
  removed_messages: 3,
  removed_reports: 1,
};

describe("deleteMockDraftRoom", () => {
  beforeEach(() => {
    h.requireAdmin.mockClear();
    h.revalidatePath.mockClear();
    h.rpc.mockReset().mockResolvedValue({ data: [REMOVED], error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("deletes nothing when the admin check refuses", async () => {
    h.requireAdmin.mockRejectedValueOnce(new Error("no"));
    await expect(deleteMockDraftRoom(ROOM)).rejects.toThrow("no");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each(["nope", "", null, 5, [ROOM], `${ROOM} `])("refuses %j as a room id", async (id) => {
    expect(await deleteMockDraftRoom(id)).toEqual({
      ok: false,
      error: "That room was not recognized. Reload the page.",
    });
    expect(h.requireAdmin).toHaveBeenCalledOnce();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("calls the one database function and reads the pages again", async () => {
    expect(await deleteMockDraftRoom(ROOM)).toEqual({ ok: true, name: "Friday Mock" });
    expect(h.rpc).toHaveBeenCalledExactlyOnceWith("mock_draft_delete_room", { p_room_id: ROOM });
    expect(h.revalidatePath.mock.calls).toEqual([["/admin/mock-draft/rooms"], ["/admin/mock-draft/reports"]]);
  });

  it("says when the room is already gone", async () => {
    h.rpc.mockResolvedValue({ data: [], error: null });
    expect(await deleteMockDraftRoom(ROOM)).toEqual({ ok: false, gone: true, error: "That room was already deleted." });
  });

  it("says in words that a failed delete deleted nothing", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "secret detail" } });
    expect(await deleteMockDraftRoom(ROOM)).toEqual({ ok: false, error: "The room was not deleted. Try again." });
  });
});
