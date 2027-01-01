import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  createRole: vi.fn(),
  updateRole: vi.fn(),
  deleteRole: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/permissions/roles-store", () => ({
  createRole: mocks.createRole,
  updateRole: mocks.updateRole,
  deleteRole: mocks.deleteRole,
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => "db" }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  createRoleAction,
  deleteRoleAction,
  updateRoleAction,
} from "./actions";

const actions = [
  ["create", () => createRoleAction({ actorId: "forged" }), mocks.createRole],
  ["update", () => updateRoleAction("r1", {}), mocks.updateRole],
  ["delete", () => deleteRoleAction("r1", 0), mocks.deleteRole],
] as const;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: "session-admin" });
});

describe("role actions", () => {
  it.each(actions)(
    "%s changes nothing without an admin",
    async (_name, run, store) => {
      mocks.requireAdmin.mockRejectedValue(new Error("redirect"));
      await expect(run()).rejects.toThrow("redirect");
      expect(store).not.toHaveBeenCalled();
    },
  );

  it.each(actions)(
    "%s takes the actor from the session and returns the refusal",
    async (_name, run, store) => {
      const refusal = { ok: false, error: "No", stale: true };
      store.mockResolvedValue(refusal);
      expect(await run()).toEqual(refusal);
      expect(store.mock.calls[0].slice(0, 2)).toEqual(["db", "session-admin"]);
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/system/roles");
    },
  );
});
