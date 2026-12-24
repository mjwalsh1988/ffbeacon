"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY, saveMembershipSettings } from "@/lib/membership/settings";
import { createAdminClient } from "@/lib/supabase/server";
import {
  draftFromSettings,
  draftSchema,
  settingsFromDraft,
  type FieldErrors,
  type SaveMembershipSettingsResult,
} from "./form-model";

const PATH = "/admin/membership/settings";
const REVIEW_FIELDS = ["perks.season", "perks.yearly"] as const;

export async function saveMembershipSettingsAction(raw: unknown): Promise<SaveMembershipSettingsResult> {
  const { userId } = await requireAdmin(PATH);

  const draft = draftSchema.safeParse(raw);
  if (!draft.success) return { ok: false, error: "The form was incomplete. Reload the page and try again." };
  const result = settingsFromDraft(draft.data);
  if (!result.ok) return refused(result.fieldErrors);
  const { settings } = result;

  const admin = createAdminClient();
  const chosen = { "perks.season": settings.perks.season, "perks.yearly": settings.perks.yearly };
  const products = await admin
    .from("products")
    .select("slug, family")
    .in("slug", Object.values(chosen));
  if (products.error) {
    console.error("[membership] review product check failed", products.error.message);
    return { ok: false, error: "The review products could not be checked, so nothing was saved. Try again." };
  }
  const reviews = new Set(
    (products.data ?? []).filter((p) => p.family === "team-review").map((p) => p.slug),
  );
  const missing = REVIEW_FIELDS.filter((field) => !reviews.has(chosen[field]));
  if (missing.length > 0) {
    return refused(Object.fromEntries(missing.map((f) => [f, "Choose a team review product."])));
  }

  const saved = await saveMembershipSettings(admin, settings, userId);
  if (!saved.ok) {
    console.error("[membership] settings save failed", saved.error);
    return { ok: false, error: "The settings could not be saved. Try again." };
  }

  // Drops this instance's copy; other instances age out inside a minute.
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  revalidatePath(PATH);
  return {
    ok: true,
    message: "Saved. The change shows everywhere within a minute.",
    draft: draftFromSettings(settings),
  };
}

function refused(fieldErrors: FieldErrors): SaveMembershipSettingsResult {
  const count = Object.keys(fieldErrors).length;
  return {
    ok: false,
    error: `Nothing was saved. ${count === 1 ? "1 field needs" : `${count} fields need`} a change.`,
    fieldErrors,
  };
}
