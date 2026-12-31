/** Suspend and lift: the call to set_account_suspension, and migration 0442. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLeagueAccessSuspension } from "./store";

vi.mock("server-only", () => ({}));

const rpc = vi.fn();
const admin = { rpc } as unknown as Parameters<typeof setLeagueAccessSuspension>[0];
const args = { userId: "u1", suspend: true, reason: "  scraping  ", adminId: "a1" };

/** The first call makes sure the record exists; the second changes it. */
function answer(change: { data: unknown; error: { message: string } | null }) {
  rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce(change);
}

beforeEach(() => rpc.mockReset());

describe("setLeagueAccessSuspension", () => {
  it.each([
    [true, "scraping"],
    [false, null],
  ])("calls the function by name when suspend is %s", async (suspend, reason) => {
    answer({ data: true, error: null });
    expect(await setLeagueAccessSuspension(admin, { ...args, suspend })).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("set_account_suspension", {
      p_user_id: "u1",
      p_suspend: suspend,
      p_reason: reason,
      p_admin_id: "a1",
    });
  });

  it("says there is no account when the function answers false", async () => {
    answer({ data: false, error: null });
    expect(await setLeagueAccessSuspension(admin, args)).toEqual({
      ok: false,
      error: "There is no account with that id.",
    });
  });

  it("passes an error on", async () => {
    answer({ data: null, error: { message: "boom" } });
    expect(await setLeagueAccessSuspension(admin, args)).toEqual({ ok: false, error: "boom" });
  });
});

describe("migration 0442", () => {
  const sql = readFileSync(
    path.resolve(__dirname, "../../supabase/migrations/0442_account_suspension_log.sql"),
    "utf8",
  );

  it("keeps the history and the function to the service role", () => {
    expect(sql).toContain("alter table public.account_suspension_log enable row level security;");
    expect(sql).toContain("revoke all on table public.account_suspension_log from anon, authenticated;");
    expect(sql).toMatch(
      /revoke all on function public\.set_account_suspension\(uuid, boolean, text, uuid\)\s+from public, anon, authenticated;/,
    );
    expect(sql).not.toMatch(/for \w+ to (anon|authenticated)/);
  });

  it("takes the arguments the code sends", () => {
    for (const name of ["p_user_id", "p_suspend", "p_reason", "p_admin_id"]) {
      expect(sql).toMatch(new RegExp(`^  ${name} `, "m"));
    }
  });
});
