import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLeagueAccessSuspensionAction } from "./actions";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const OTHER_ADMIN = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";

const write = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/lib/admin-auth", () => ({
  requireAdmin: async () => ({ userId: "11111111-1111-4111-8111-111111111111" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/account-tracking/store", () => ({
  SUSPENSION_REASON_MAX_CHARS: 500,
  backfillAccountRecords: vi.fn(),
  setLeagueAccessSuspension: write,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          maybeSingle: async () => ({ data: { is_admin: id === OTHER_ADMIN }, error: null }),
        }),
      }),
    }),
  }),
}));

const suspend = (userId: string) =>
  setLeagueAccessSuspensionAction({ userId, suspend: true, reason: "abuse" });

describe("setLeagueAccessSuspensionAction", () => {
  beforeEach(() => write.mockClear());

  it.each([ADMIN, OTHER_ADMIN])("refuses to suspend an admin (%s)", async (id) => {
    expect(await suspend(id)).toEqual({ ok: false, error: "Admin accounts cannot be suspended." });
    expect(write).not.toHaveBeenCalled();
  });

  it("suspends a member", async () => {
    expect(await suspend(MEMBER)).toEqual({ ok: true });
    expect(write).toHaveBeenCalledTimes(1);
  });
});
