/**
 * Owns the cached answer to "may the menu and the tools page list the mock
 * draft". Those render on every page, prerendered ones included, so they must not
 * read the database uncached. Pages that decide access use isMockDraftEnabled.
 *
 * A failed read is thrown inside the cache, so it is never stored. With nothing
 * stored it reads as "not listed". With an old answer stored, Next keeps serving
 * it while the read behind it fails, so an answer more than 15 minutes old also
 * reads as "not listed". After 15 quiet minutes the first reader sees no listing
 * once. Revalidate MOCK_DRAFT_LISTED_CACHE_TAG when the switch is saved. The
 * five minutes are the backstop.
 */

import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { readSettingsRow } from "@/lib/admin-settings-row";
import { createAdminClient } from "@/lib/supabase/server";
import { parseMockDraftSettings } from "./settings-rules";

export const MOCK_DRAFT_LISTED_CACHE_TAG = "mock-draft-listed";

/** Part of the stored entry's key, raised when its shape changes. */
const CACHE_KEY = "mock-draft-listed-2";
const MAX_AGE_MS = 15 * 60_000;

async function fetchSwitch(): Promise<{ on: boolean; readAt: number }> {
  const row = await readSettingsRow(createAdminClient(), "mock_draft_settings");
  if (!row.ok) throw new Error("mock draft settings read failed");
  return { on: parseMockDraftSettings(row.stored).settings.feature.enabled, readAt: Date.now() };
}

export const isMockDraftListed = cache(async (): Promise<boolean> => {
  try {
    const { on, readAt } = await unstable_cache(fetchSwitch, [CACHE_KEY], {
      revalidate: 300,
      tags: [MOCK_DRAFT_LISTED_CACHE_TAG],
    })();
    return on && Date.now() - readAt <= MAX_AGE_MS;
  } catch {
    return false;
  }
});
