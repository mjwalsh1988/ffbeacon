"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { bustMemo } from "@/lib/memo-ttl";
import { validateManagerPulseSettings } from "@/lib/manager-pulse/validate";
import { saveManagerPulseSettings } from "@/lib/manager-pulse/settings";

export type ActionResult = { ok: true; updatedAt: string } | { ok: false; error: string };

/**
 * Persist the Manager Pulse settings (single global row). Admin-only and
 * validated server-side: the client payload is never trusted, it must pass the
 * full schema before it is written via the service-role client.
 *
 * Saving does NOT recompute existing reports. Every report and tendency row
 * recomputes on its own next read once the stored TTL or model version says it
 * is stale. Bump the model version to force every report to rebuild on next
 * view.
 *
 * `expectedUpdatedAt` is the version the form was filled from. A save over a
 * newer version is refused.
 */
export async function saveManagerPulseSettingsAction(
  raw: unknown,
  expectedUpdatedAt: string | null,
): Promise<ActionResult> {
  const { userId } = await requireAdmin("/admin/manager-pulse");

  const validated = validateManagerPulseSettings(raw);
  if (!validated.ok) return { ok: false, error: validated.error };

  if (
    expectedUpdatedAt !== null &&
    (typeof expectedUpdatedAt !== "string" || Number.isNaN(Date.parse(expectedUpdatedAt)))
  ) {
    return { ok: false, error: "Reload the page and try again." };
  }

  const admin = createAdminClient();
  const result = await saveManagerPulseSettings(
    admin,
    validated.settings,
    userId,
    expectedUpdatedAt,
  );
  if (!result.ok) return result;

  bustMemo("settings:manager_pulse");
  revalidatePath("/admin/manager-pulse");
  return result;
}
