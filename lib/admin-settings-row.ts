/**
 * The single "global" settings row behind an admin form that saves the whole
 * document back.
 *
 * The public loaders fall back to the code defaults, which is right for a page
 * that must render and wrong for a form: a form filled with defaults after a
 * failed read writes them over the real settings on Save. So a form reads here
 * (never cached, a failed read is said to be one) and saves on the condition
 * that the row still carries the updated_at the form was filled from, so two
 * open copies cannot overwrite each other unnoticed.
 *
 * Service-role client only; every one of these tables is closed to the rest.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { JsonColumn } from "./json-column";

export type SettingsTable =
  | "faab_calculator_settings"
  | "league_power_pulse_settings"
  | "long_shot_settings"
  | "membership_settings"
  | "mock_draft_settings"
  | "on_the_clock_settings"
  | "ranking_builder_settings"
  | "signal_scout_settings"
  | "would_you_rather_settings";

const ROW_ID = "global";

export const SETTINGS_CHANGED =
  "These settings were changed after this page was opened, possibly by your own last save. This save was not stored. Reload the page to see the current ones.";

export const SETTINGS_UNREAD =
  "The saved settings could not be read, so the form is not shown. Reload this page to try again.";

/** For a form whose stored row no longer passes validation. */
export const SETTINGS_INVALID =
  "The saved settings do not pass the current checks, so this form shows defaults in place of what could not be used. Saving replaces what is stored.";

export type SettingsRowRead =
  { ok: true; stored: unknown; updatedAt: string | null } | { ok: false };

/** What a strict loader hands an admin page. */
export type SettingsForEdit<T> =
  { ok: true; settings: T; updatedAt: string | null; invalid: boolean } | { ok: false };

export type SettingsRowWrite =
  { ok: true; updatedAt: string } | { ok: false; error: string; changed: boolean };

/** `stored` and `updatedAt` are null when nothing has been saved yet. */
export async function readSettingsRow(
  admin: SupabaseClient<Database>,
  table: SettingsTable,
): Promise<SettingsRowRead> {
  try {
    const { data, error } = await admin
      // The tables share these columns; the cast picks one of them for the types.
      .from(table as "faab_calculator_settings")
      .select("settings, updated_at")
      .eq("id", ROW_ID)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { ok: true, stored: data?.settings ?? null, updatedAt: data?.updated_at ?? null };
  } catch (err) {
    console.error(`[${table}] admin read failed:`, err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

/**
 * `expectedUpdatedAt` comes from the browser: the updated_at the form was
 * filled from, or null when there was no row. Returns the new one for the next
 * save.
 */
export async function writeSettingsRow(
  admin: SupabaseClient<Database>,
  table: SettingsTable,
  settings: unknown,
  userId: string | null,
  expectedUpdatedAt: unknown,
): Promise<SettingsRowWrite> {
  if (
    expectedUpdatedAt !== null &&
    (typeof expectedUpdatedAt !== "string" || Number.isNaN(Date.parse(expectedUpdatedAt)))
  ) {
    return { ok: false, error: "Reload the page and try again.", changed: false };
  }
  const values = {
    settings: settings as JsonColumn,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };
  const target = admin.from(table as "faab_calculator_settings");
  const { data, error } =
    expectedUpdatedAt === null
      ? await target
          .insert({ id: ROW_ID, ...values })
          .select("updated_at")
          .maybeSingle()
      : await target
          .update(values)
          .eq("id", ROW_ID)
          .eq("updated_at", expectedUpdatedAt)
          .select("updated_at")
          .maybeSingle();
  // 23505: a row was created since the form found none.
  if (error && error.code !== "23505") return { ok: false, error: error.message, changed: false };
  if (error || !data) return { ok: false, error: SETTINGS_CHANGED, changed: true };
  return { ok: true, updatedAt: data.updated_at };
}
