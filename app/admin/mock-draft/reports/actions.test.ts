import { beforeEach, describe, expect, it, vi } from "vitest";
import { muteChatSender } from "./actions";

const REPORT = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({
  requireAdmin: vi.fn(async () => ({ userId: "session-admin" })),
  mute: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: h.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/mock-draft/server/moderation", () => ({
  dismissReport: vi.fn(),
  removeReportedMessage: vi.fn(),
  muteReportedSender: h.mute,
}));

describe("muteChatSender", () => {
  beforeEach(() => {
    h.requireAdmin.mockClear();
    h.mute.mockClear();
  });

  it("refuses a bad id before anything else", async () => {
    expect((await muteChatSender("nope")).ok).toBe(false);
    expect(h.requireAdmin).not.toHaveBeenCalled();
    expect(h.mute).not.toHaveBeenCalled();
  });

  it("writes nothing when the admin check refuses", async () => {
    h.requireAdmin.mockRejectedValueOnce(new Error("no"));
    await expect(muteChatSender(REPORT)).rejects.toThrow("no");
    expect(h.mute).not.toHaveBeenCalled();
  });

  it("acts as the signed in admin", async () => {
    expect(await muteChatSender(REPORT)).toEqual({ ok: true });
    expect(h.mute).toHaveBeenCalledWith({}, REPORT, "session-admin");
  });
});
