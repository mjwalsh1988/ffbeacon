"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import {
  dismissReport,
  muteReportedSender,
  removeReportedMessage,
  type ModerationResult,
} from "@/lib/mock-draft/server/moderation";
import { createAdminClient } from "@/lib/supabase/server";

const PAGE = "/admin/mock-draft/reports";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validate, then check the admin, then write. The actor comes from the session. */
async function run(
  reportId: unknown,
  work: typeof dismissReport,
): Promise<ModerationResult> {
  if (typeof reportId !== "string" || !UUID.test(reportId)) {
    return { ok: false, error: "That report was not recognized. Reload the page." };
  }
  const { userId } = await requireAdmin(PAGE);
  try {
    const result = await work(createAdminClient(), reportId, userId);
    revalidatePath(PAGE);
    return result;
  } catch (error) {
    console.error("[admin/mock-draft/reports] action failed", error);
    return { ok: false, error: "That did not work. Reload the page to see what changed." };
  }
}

export async function dismissChatReport(reportId: unknown): Promise<ModerationResult> {
  return run(reportId, dismissReport);
}

export async function removeChatMessage(reportId: unknown): Promise<ModerationResult> {
  return run(reportId, removeReportedMessage);
}

export async function muteChatSender(reportId: unknown): Promise<ModerationResult> {
  return run(reportId, muteReportedSender);
}
