"use server";

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { checkSession } from "@/lib/auth/session-check";
import { getKind } from "@/lib/mock-draft/kinds";
import { createPoolLoaders } from "@/lib/mock-draft/pool-loader";
import { readFormatRanks } from "@/lib/mock-draft/server/choose-pick";
import { claimSlot } from "@/lib/mock-draft/server/limits";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { isTrayDock, type TrayDock } from "@/lib/mock-draft/tray-layout";
import { DRAFT_KIND_SLUGS } from "@/lib/mock-draft/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const NOT_READ = "That order is not available right now.";

export type FormatRanksAnswer =
  | { ok: true; ranks: [playerId: string, rank: number][] }
  | { ok: false; message: string };

/**
 * FF Beacon ranks in another dynasty format, for a member who orders their mock
 * draft list by them. The same public ranks the rankings page shows, from the copy the
 * computer uses when it picks from that list.
 */
export async function formatRanksAction(formatSlug: string): Promise<FormatRanksAnswer> {
  const refuse = (message = NOT_READ): FormatRanksAnswer => ({ ok: false, message });
  try {
    if (typeof formatSlug !== "string" || !(await requireMockDraftSettings()).feature.enabled) return refuse();
    const session = await checkSession(await createClient());
    if (session.state !== "user") return refuse();
    const suspended = await suspendedRefusal();
    if (suspended) return refuse(suspended);
    const limited = await claimSlot("read", session.userId);
    if (limited) return refuse(limited.message);

    const admin = createAdminClient();
    const lists = await Promise.all(
      DRAFT_KIND_SLUGS.map((slug) => getKind(slug)?.formats(createPoolLoaders(admin)) ?? []),
    );
    if (!lists.flat().some((format) => format.slug === formatSlug)) return refuse();

    const ranks = [...(await readFormatRanks(admin, formatSlug))];
    return { ok: true, ranks };
  } catch (error) {
    console.error("[mock draft] format ranks not read", error);
    return refuse();
  }
}

/** The columns to write, or null for anything that is not one or both choices. */
function trayColumns(change: unknown): { mock_draft_tray_dock?: TrayDock; mock_draft_tray_wide?: boolean } | null {
  if (typeof change !== "object" || change === null || Array.isArray(change)) return null;
  const keys = Object.keys(change);
  if (keys.length === 0 || keys.some((key) => key !== "dock" && key !== "wide")) return null;
  const { dock, wide } = change as { dock?: unknown; wide?: unknown };
  if (keys.includes("dock") && !isTrayDock(dock)) return null;
  if (keys.includes("wide") && typeof wide !== "boolean") return null;
  return {
    ...(isTrayDock(dock) ? { mock_draft_tray_dock: dock } : {}),
    ...(typeof wide === "boolean" ? { mock_draft_tray_wide: wide } : {}),
  };
}

/**
 * Saves where a member keeps the draft tray, for their account. The member comes from the
 * session and never from the caller, and the write is theirs, under row level security.
 */
export async function saveTrayLayoutAction(change: { dock?: TrayDock; wide?: boolean }): Promise<{ ok: boolean }> {
  try {
    if (!(await requireMockDraftSettings()).feature.enabled) return { ok: false };
    const supabase = await createClient();
    const session = await checkSession(supabase);
    if (session.state !== "user" || (await suspendedRefusal())) return { ok: false };
    const columns = trayColumns(change);
    if (!columns || (await claimSlot("view", session.userId))) return { ok: false };

    // The row may not be there yet. Only the changed choice is written.
    const { error } = await supabase
      .from("user_preferences")
      .upsert(
        { user_id: session.userId, ...columns, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (error) {
    console.error("[mock draft] tray layout not saved", error);
    return { ok: false };
  }
}
