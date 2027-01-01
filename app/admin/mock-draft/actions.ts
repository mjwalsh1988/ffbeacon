"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { MOCK_DRAFT_LISTED_CACHE_TAG } from "@/lib/mock-draft/listed";
import { updateMockDraftSettings, type MockDraftSettingsSave } from "@/lib/mock-draft/settings-store";

/**
 * Save part of the mock draft settings. Admin only; every value is checked on
 * the server and updated_by comes from the session.
 */
export async function saveMockDraftSettings(
  patch: unknown,
  expectedUpdatedAt: string | null,
): Promise<MockDraftSettingsSave> {
  const { userId } = await requireAdmin("/admin/mock-draft");
  const saved = await updateMockDraftSettings(createAdminClient(), patch, userId, expectedUpdatedAt);
  if (saved.ok) {
    revalidatePath("/admin/mock-draft");
    // The menu and the tools page.
    revalidateTag(MOCK_DRAFT_LISTED_CACHE_TAG);
    // Each of these files names mock drafts only while the switch is on.
    for (const path of ["/llms.txt", "/llms-full.txt", "/sitemaps/core.xml"]) {
      revalidatePath(path);
    }
  }
  return saved;
}
