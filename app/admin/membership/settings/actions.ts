"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { bustMemo } from "@/lib/memo-ttl";
import { programStart } from "@/lib/membership/features";
import {
  loadMembershipSettingsStrict,
  MEMBERSHIP_SETTINGS_MEMO_KEY,
  saveMembershipSettings,
} from "@/lib/membership/settings";
import { createAdminClient } from "@/lib/supabase/server";
import { dateChangeQuestion } from "./date-change";
import {
  draftFromSettings,
  draftSchema,
  settingsFromDraft,
  type DateChangeQuestion,
  type FieldErrors,
  type SaveMembershipSettingsResult,
} from "./form-model";

const PATH = "/admin/membership/settings";
const REVIEW_FIELDS = ["perks.season", "perks.yearly"] as const;

/**
 * Save the whole form. `agreed` is the key of the date question the admin said yes
 * to; without it, a new paywall date that touches sold memberships is not saved.
 * `expectedUpdatedAt` is the version the form was filled from.
 */
export async function saveMembershipSettingsAction(
  raw: unknown,
  agreed: unknown,
  expectedUpdatedAt: string | null,
): Promise<SaveMembershipSettingsResult> {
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
    .select("slug, name, family, price_cents, is_active")
    .in("slug", Object.values(chosen));
  if (products.error) {
    console.error("[membership] review product check failed", products.error.message);
    return { ok: false, error: "The review products could not be checked, so nothing was saved. Try again." };
  }
  const problems: FieldErrors = {};
  for (const field of REVIEW_FIELDS) {
    const product = (products.data ?? []).find((p) => p.slug === chosen[field]);
    if (product?.family !== "team-review") {
      problems[field] = "Choose a team review product.";
    } else if (settings.sales.enabled && !product.is_active) {
      // perk-codes.ts issues no code for a product that is off sale.
      problems[field] =
        "This review is off sale, so buyers would not get their code. Choose another, or put it back on sale first.";
    }
  }
  if (chosen["perks.season"] === chosen["perks.yearly"]) {
    problems["perks.yearly"] ??=
      "Choose a different review from the season pass one. A year comes with the Premium Review.";
  }
  // Nothing on a product says which review is the Premium one, but it is the dearer.
  const [season, yearly] = REVIEW_FIELDS.map((field) =>
    (products.data ?? []).find((p) => p.slug === chosen[field]),
  );
  if (season && yearly && season.price_cents > yearly.price_cents) {
    problems["perks.yearly"] ??= `${yearly.name} costs less than ${season.name}, the season pass review. A year comes with the Premium Review, so the two look swapped.`;
  }
  if (Object.keys(problems).length > 0) return refused(problems);

  let question: DateChangeQuestion | null;
  try {
    question = await dateChangeQuestion(admin, await savedStart(admin), programStart(settings), new Date());
  } catch (err) {
    console.error("[membership] sold period count failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "The memberships already sold could not be counted, so nothing was saved. Try again." };
  }
  if (question && question.key !== agreed) {
    return { ok: false, error: "Nothing is saved yet. Answer the question about the paywall date.", question };
  }

  const saved = await saveMembershipSettings(admin, settings, userId, expectedUpdatedAt);
  if (!saved.ok) {
    console.error("[membership] settings save failed", saved.error);
    return {
      ok: false,
      error: saved.changed ? saved.error : "The settings could not be saved. Try again.",
    };
  }

  // Drops this instance's copy; other instances age out inside a minute.
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  revalidatePath(PATH);
  // Both print the paywall date and the ranking board limits.
  revalidatePath("/llms.txt");
  revalidatePath("/llms-full.txt");
  return {
    ok: true,
    message: "Saved. The change shows everywhere within a minute.",
    draft: draftFromSettings(settings),
    updatedAt: saved.updatedAt,
  };
}

/** The paywall start as stored now, or null when the row cannot be read. */
async function savedStart(admin: ReturnType<typeof createAdminClient>): Promise<Date | null> {
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  try {
    return programStart(await loadMembershipSettingsStrict(admin));
  } catch (err) {
    console.error("[membership] saved date read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

function refused(fieldErrors: FieldErrors): SaveMembershipSettingsResult {
  const count = Object.keys(fieldErrors).length;
  return {
    ok: false,
    error: `Nothing was saved. ${count === 1 ? "1 field needs" : `${count} fields need`} a change.`,
    fieldErrors,
  };
}
