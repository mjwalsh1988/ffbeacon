import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  setMemberRole: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/permissions/roles-store", () => ({
  setMemberRole: mocks.setMemberRole,
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => "db" }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { setMemberRoleAction } from "./role-actions";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: "session-admin" });
  mocks.setMemberRole.mockResolvedValue({ ok: true });
});

describe("setMemberRoleAction", () => {
  it("changes nothing without an admin", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("redirect"));
    await expect(setMemberRoleAction({})).rejects.toThrow("redirect");
    expect(mocks.setMemberRole).not.toHaveBeenCalled();
  });

  it("takes the actor from the session and drops extra fields", async () => {
    await setMemberRoleAction({
      userId: "u",
      roleId: "r",
      grant: true,
      actorId: "forged",
    });
    expect(mocks.setMemberRole).toHaveBeenCalledWith("db", "session-admin", {
      userId: "u",
      roleId: "r",
      grant: true,
    });
  });

  it.each([null, "text"])("passes nothing on from %s", async (raw) => {
    await setMemberRoleAction(raw);
    expect(mocks.setMemberRole).toHaveBeenCalledWith("db", "session-admin", {
      userId: undefined,
      roleId: undefined,
      grant: undefined,
    });
  });

  it("returns the store's refusal", async () => {
    const refusal = { ok: false, error: "No", stale: true };
    mocks.setMemberRole.mockResolvedValue(refusal);
    expect(await setMemberRoleAction({})).toEqual(refusal);
  });
});
