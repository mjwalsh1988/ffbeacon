/** A good save clears everything stored that lists mock drafts. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.hoisted(() => vi.fn());
const revalidateTag = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath, revalidateTag }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/mock-draft/settings-store", () => ({ updateMockDraftSettings: update }));
vi.mock("@/lib/mock-draft/listed", () => ({ MOCK_DRAFT_LISTED_CACHE_TAG: "mock-draft-listed" }));

const { saveMockDraftSettings } = await import("./actions");

beforeEach(() => {
  revalidatePath.mockClear();
  revalidateTag.mockClear();
});

describe("saveMockDraftSettings", () => {
  it("clears the menu flag and every stored file that lists mock drafts after a good save", async () => {
    update.mockResolvedValue({ ok: true });
    await saveMockDraftSettings({}, null);
    expect(revalidateTag).toHaveBeenCalledWith("mock-draft-listed");
    for (const path of ["/admin/mock-draft", "/llms.txt", "/llms-full.txt", "/sitemaps/core.xml"]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
  });

  it("clears nothing when the save is refused", async () => {
    update.mockResolvedValue({ ok: false, error: "no", errors: [] });
    await saveMockDraftSettings({}, null);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
