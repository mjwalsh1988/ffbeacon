import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  plan: vi.fn(),
  generate: vi.fn(),
  attempts: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: vi.fn(async () => ({ userId: "admin" })) }));
vi.mock("@/lib/long-shot/generate", () => ({ planPuzzle: h.plan, generatePuzzle: h.generate }));
vi.mock("@/lib/long-shot/settle", () => ({ settlePuzzle: vi.fn() }));
vi.mock("@/lib/long-shot/settings", () => ({
  loadLongShotSettings: vi.fn(async () => ({})),
  saveLongShotSettings: vi.fn(),
  validateLongShotSettings: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      table === "long_shot_attempts"
        ? { select: () => ({ eq: () => h.attempts() }) }
        : {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { id: "old", seed_salt: 0 }, error: null }) }),
            }),
            delete: () => ({ eq: () => ({ select: h.remove }) }),
          },
  }),
}));

import { regenerateDate } from "./actions";

describe("regenerateDate", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.plan.mockReset().mockResolvedValue({ prompts: [{}] });
    h.generate.mockReset().mockResolvedValue({ ok: true, promptCount: 5, status: "ready", created: true });
    h.attempts.mockReset().mockResolvedValue({ count: 0, error: null });
    h.remove.mockReset().mockResolvedValue({ data: [{ id: "old" }], error: null });
  });

  it("keeps the old puzzle when no prompt passes", async () => {
    h.plan.mockResolvedValue({ prompts: [] });
    const res = await regenerateDate("2026-12-01");
    expect(res).toEqual({
      ok: false,
      error: "No prompt passed its bounds for 2026-12-01. The old puzzle was kept.",
    });
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("keeps the old puzzle when planning throws", async () => {
    h.plan.mockRejectedValue(new Error("boom"));
    expect((await regenerateDate("2026-12-02")).ok).toBe(false);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("checks for attempts again after planning", async () => {
    h.attempts.mockResolvedValueOnce({ count: 0, error: null }).mockResolvedValue({ count: 1, error: null });
    const res = await regenerateDate("2026-12-03");
    expect(res).toEqual({ ok: false, error: "Refused: 1 attempt already exist for 2026-12-03." });
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("writes the plan it already built", async () => {
    const plan = { prompts: [{}] };
    h.plan.mockResolvedValue(plan);
    expect((await regenerateDate("2026-12-04")).ok).toBe(true);
    expect(h.generate.mock.calls[0][5]).toBe(plan);
    expect(h.plan).toHaveBeenCalledTimes(1);
  });

  it("says the old puzzle was removed when it built a new one", async () => {
    const res = await regenerateDate("2026-12-06");
    expect(res).toEqual({
      ok: true,
      message: "Built 2026-12-06 with salt 1: 5 prompts. The old puzzle was removed.",
    });
  });

  it("does not say Built when another process wrote the date first", async () => {
    h.generate.mockResolvedValue({ ok: true, promptCount: 5, status: "ready", created: false });
    const res = await regenerateDate("2026-12-07");
    expect(res).toEqual({
      ok: false,
      error: "Another process built 2026-12-07 first, so this one was not saved. Reload to see it.",
    });
  });

  it("writes nothing when the delete removed no row", async () => {
    h.remove.mockResolvedValue({ data: [], error: null });
    expect((await regenerateDate("2026-12-08")).ok).toBe(false);
    expect(h.generate).not.toHaveBeenCalled();
  });

  it("says the old puzzle is gone when the write fails", async () => {
    h.generate.mockRejectedValue(new Error("insert failed"));
    const res = await regenerateDate("2026-12-05");
    expect(res).toEqual({
      ok: false,
      error: "The old puzzle for 2026-12-05 was removed, but the new one could not be saved. Regenerate again.",
    });
  });
});
