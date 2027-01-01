/**
 * Reading and saving the one mock_draft_settings row. The rules for every value
 * are in settings-rules.ts.
 *
 * The table is closed to everyone but the service role. A missing row, a broken
 * row or a failed read gives the code defaults with the feature OFF. Where "off"
 * answers "not found", use requireMockDraftSettings, which throws for a failed read.
 */

import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readSettingsRow, writeSettingsRow, type SettingsForEdit } from "@/lib/admin-settings-row";
import { createAdminClient } from "@/lib/supabase/server";
import {
  applyMockDraftPatch,
  defaultMockDraftSettings,
  parseMockDraftSettings,
  type MockDraftSettings,
  type SettingsError,
} from "./settings-rules";

type Client = SupabaseClient<Database>;

const TABLE = "mock_draft_settings";

/** Null when the row could not be read. */
const readSettings = cache(async (): Promise<MockDraftSettings | null> => {
  const row = await readSettingsRow(createAdminClient(), TABLE);
  if (!row.ok) return null;
  const { settings, invalid } = parseMockDraftSettings(row.stored);
  if (invalid) {
    console.error(
      settings.blockedWordsUnreadable
        ? "Mock draft settings: the blocked words list could not be read. Chat must not accept messages."
        : "Mock draft settings: a stored value could not be used, so its default applies.",
    );
  }
  return settings;
});

/**
 * The settings as stored now. Never throws.
 *
 * A page render reads the row once. React cache does not reach route handlers,
 * so an API route calls this once per request and reads feature.enabled from the
 * result, without also calling isMockDraftEnabled.
 */
export async function getMockDraftSettings(): Promise<MockDraftSettings> {
  return (await readSettings()) ?? { ...defaultMockDraftSettings(), blockedWordsUnreadable: true };
}

/**
 * The same settings, but a failed read throws. For a room's page, routes and pictures:
 * "switched off" there says that the room is gone, and that must not be said for a read
 * that only needs another try. The caller answers so that nothing keeps the failure.
 */
export async function requireMockDraftSettings(): Promise<MockDraftSettings> {
  const settings = await readSettings();
  if (!settings) throw new Error("mock draft settings read failed");
  return settings;
}

/** The feature switch. False when the settings cannot be read. */
export async function isMockDraftEnabled(): Promise<boolean> {
  return (await getMockDraftSettings()).feature.enabled;
}

/** For the admin page: never cached, and a failed read is said to be one. */
export async function readMockDraftSettingsForEdit(
  admin: Client,
): Promise<SettingsForEdit<MockDraftSettings>> {
  const row = await readSettingsRow(admin, TABLE);
  if (!row.ok) return row;
  return { ok: true, updatedAt: row.updatedAt, ...parseMockDraftSettings(row.stored) };
}

export type MockDraftSettingsSave =
  | { ok: true; updatedAt: string; settings: MockDraftSettings }
  | { ok: false; error: string; errors: SettingsError[] };

/**
 * Check a change, then save the whole row. Nothing is written when any value is
 * refused, when the row cannot be read, or when it changed after
 * `expectedUpdatedAt`. The caller checks that the user is an admin.
 */
export async function updateMockDraftSettings(
  admin: Client,
  patch: unknown,
  userId: string,
  expectedUpdatedAt: unknown,
): Promise<MockDraftSettingsSave> {
  const read = await readMockDraftSettingsForEdit(admin);
  if (!read.ok) {
    return { ok: false, error: "The saved settings could not be read, so nothing was saved. Try again.", errors: [] };
  }
  const next = applyMockDraftPatch(read.settings, patch);
  if (!next.ok) {
    return { ok: false, error: next.errors.map((e) => e.message).join(" "), errors: next.errors };
  }
  // Both are worked out on every read and are not stored.
  const { weights: _weights, blockedWordsUnreadable: _unreadable, ...stored } = next.settings;
  const saved = await writeSettingsRow(admin, TABLE, stored, userId, expectedUpdatedAt);
  if (!saved.ok) return { ok: false, error: saved.error, errors: [] };
  return { ok: true, updatedAt: saved.updatedAt, settings: next.settings };
}
