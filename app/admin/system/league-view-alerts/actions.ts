"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { validateLeagueViewAlertSettings } from "@/lib/league-view-alert-settings";
import { saveLeagueViewAlertSettings } from "@/lib/league-view-alert-store";

export type ActionResult = { ok: true } | { ok: false; error: string };

const PAGE = "/admin/system/league-view-alerts";

/**
 * Persist the league view cap alert settings (single global row). Admin-only
 * and validated server-side: the client payload must pass the full check
 * before it is written with the service-role client. The next cron run, at
 * most 15 minutes away, reads the new values.
 */
export async function saveLeagueViewAlertSettingsAction(raw: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(PAGE);

  const validated = validateLeagueViewAlertSettings(raw);
  if (!validated.ok) return { ok: false, error: validated.error };

  const admin = createAdminClient();
  const result = await saveLeagueViewAlertSettings(admin, validated.settings, userId);
  if (!result.ok) return result;

  revalidatePath(PAGE);
  return { ok: true };
}
