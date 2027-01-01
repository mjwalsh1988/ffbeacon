"use server";

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { checkSession } from "@/lib/auth/session-check";
import { getKind } from "@/lib/mock-draft/kinds";
import { createPoolLoaders } from "@/lib/mock-draft/pool-loader";
import { readFormatRanks } from "@/lib/mock-draft/server/choose-pick";
import { claimSlot } from "@/lib/mock-draft/server/limits";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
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
