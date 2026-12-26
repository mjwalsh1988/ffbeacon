import "server-only";

/**
 * Load and save the Beacon Ranker settings (migration 0306).
 *
 * The table is service-role only, so this runs server-side with the admin
 * client. A missing row, an unreadable row, or a query error all degrade to the
 * code defaults: a reader must never be unable to rank players because an admin
 * has not saved settings yet.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { memoTtl } from "@/lib/memo-ttl";
import {
  readSettingsRow,
  writeSettingsRow,
  type SettingsForEdit,
  type SettingsRowWrite,
} from "@/lib/admin-settings-row";
import {
  DEFAULT_RANKING_BUILDER_SETTINGS,
  type RankingBuilderSettings,
} from "./default-settings";
import { mergeRankingBuilderSettings, rankingBuilderSettingsSchema } from "./validate";

export const RANKING_BUILDER_SETTINGS_ID = "global";
export const RANKING_BUILDER_SETTINGS_MEMO = "settings:ranking_builder";

/** Same row for every caller, admin-edited only: memoised for a minute. */
export async function loadRankingBuilderSettings(
  admin: SupabaseClient<Database>,
): Promise<RankingBuilderSettings> {
  return memoTtl(RANKING_BUILDER_SETTINGS_MEMO, 60_000, async () => {
    try {
      const { data, error } = await admin
        .from("ranking_builder_settings")
        .select("settings")
        .eq("id", RANKING_BUILDER_SETTINGS_ID)
        .maybeSingle();
      if (error || !data?.settings) return DEFAULT_RANKING_BUILDER_SETTINGS;
      return mergeRankingBuilderSettings(data.settings);
    } catch {
      return DEFAULT_RANKING_BUILDER_SETTINGS;
    }
  });
}

/**
 * Persist a full, already validated settings document. Admin server actions
 * only. Refused when the row changed after `expectedUpdatedAt`, the version the
 * form was filled from.
 */
export async function saveRankingBuilderSettings(
  supabase: SupabaseClient<Database>,
  settings: RankingBuilderSettings,
  updatedBy: string | null,
  expectedUpdatedAt: string | null,
): Promise<SettingsRowWrite> {
  return writeSettingsRow(supabase, "ranking_builder_settings", settings, updatedBy, expectedUpdatedAt);
}

/** For the admin form: never cached, and a failed read is said to be one. */
export async function readRankingBuilderSettingsForEdit(
  admin: Parameters<typeof readSettingsRow>[0],
): Promise<SettingsForEdit<RankingBuilderSettings>> {
  const row = await readSettingsRow(admin, "ranking_builder_settings");
  if (!row.ok) return row;
  const { stored, updatedAt } = row;
  if (stored === null) return { ok: true, settings: DEFAULT_RANKING_BUILDER_SETTINGS, updatedAt, invalid: false };
  const parsed = rankingBuilderSettingsSchema.safeParse(stored).success ? mergeRankingBuilderSettings(stored) : null;
  return { ok: true, settings: parsed ?? DEFAULT_RANKING_BUILDER_SETTINGS, updatedAt, invalid: parsed === null };
}
