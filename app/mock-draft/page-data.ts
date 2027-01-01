/**
 * What both mock draft pages read on the server for their form and room.
 *
 * It never opens a room: that joins the reader to it, and a prefetched link would
 * do the same. A read that fails leaves its part empty, because the room itself
 * does not need it.
 */

import "server-only";
import type { RoomPageData } from "@/components/mock-draft/room/room-client";
import { mergeCpuWeights } from "@/lib/mock-draft/cpu-weights";
import { getKind } from "@/lib/mock-draft/kinds";
import { createPoolLoaders } from "@/lib/mock-draft/pool-loader";
import { nextRookieClassYear } from "@/lib/mock-draft/rookie-picks";
import { hasBlockedWord, memberName } from "@/lib/mock-draft/server/names";
import { getMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { DEFAULT_TRAY_LAYOUT, isTrayDock, type TrayLayout } from "@/lib/mock-draft/tray-layout";
import type { DraftKindSlug } from "@/lib/mock-draft/types";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { describeSource, getAvailableSources } from "@/lib/source";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const KIND_SLUG: DraftKindSlug = "dynasty-startup";

/** Where the member keeps the draft tray. A room opens without it, so a failed read is the default. */
async function readTrayLayout(userId: string): Promise<TrayLayout> {
  try {
    const { data, error } = await (await createClient())
      .from("user_preferences")
      .select("mock_draft_tray_dock, mock_draft_tray_wide")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return DEFAULT_TRAY_LAYOUT;
    const dock = data.mock_draft_tray_dock;
    return { dock: isTrayDock(dock) ? dock : DEFAULT_TRAY_LAYOUT.dock, wide: data.mock_draft_tray_wide };
  } catch (error) {
    console.error("[mock draft] tray layout not read for the page", error);
    return DEFAULT_TRAY_LAYOUT;
  }
}

export async function readMockDraftPageData(userId: string): Promise<RoomPageData> {
  const admin = createAdminClient();
  const kind = getKind(KIND_SLUG);
  if (!kind) throw new Error(`mock draft kind not found: ${KIND_SLUG}`);
  const settings = await getMockDraftSettings();

  const [formats, sources, name, trayLayout] = await Promise.all([
    kind.formats(createPoolLoaders(admin)).catch((error) => {
      console.error("[mock draft] formats not read for the page", error);
      return [];
    }),
    createClient().then(getAvailableSources),
    memberName(admin, userId).catch((error) => {
      console.error("[mock draft] name not read for the page", error);
      return undefined;
    }),
    readTrayLayout(userId),
  ]);
  const usable = Boolean(name) && !hasBlockedWord(name ?? "", settings.blockedWords);

  return {
    memberId: userId,
    formats,
    cpuProfile: mergeCpuWeights(kind.cpuProfile, settings.cpuWeights),
    // Every room's players, ranks and pick values come from this source
    // (pool-loader.ts), whatever the site's default is.
    sourceName: describeSource(sources, FFBEACON_SOURCE_SLUG),
    memberName: usable ? (name ?? "") : "",
    // A name that could not be read is not a missing one. The server asks if it is.
    needsName: name !== undefined && !usable,
    rookieClassYear: nextRookieClassYear(new Date(), settings.rookieClassYear),
    trayLayout,
  };
}
