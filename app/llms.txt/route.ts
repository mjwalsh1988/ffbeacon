import { buildLlmsTxt } from "@/lib/llms/llms-txt";
import { loadLlmsData } from "@/lib/llms/data";
import { loadAdWindow, loadBoardCost, loadMembershipCostOrNull, loadMockBoards } from "@/lib/membership/ad-state";
import { loadMembershipSettings, MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { bustMemo } from "@/lib/memo-ttl";
import { isMockDraftEnabled } from "@/lib/mock-draft/settings-store";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * /llms.txt, following the llms.txt v2 shape (llmstxt.org).
 *
 * A curated markdown map of the site written for answer engines and agents
 * rather than for browsers. sitemap.xml enumerates every URL for a crawler that
 * wants all of them; this gives a model the shape of the site in one fetch, so
 * it can pick the two or three pages it actually needs.
 *
 * The document itself is built in lib/llms/llms-txt.ts from registries the rest
 * of the site already reads, so a tool, guide, format, value source or Brief
 * category cannot exist in the product and be missing here.
 *
 * Served as text/plain; charset=utf-8, which is what the convention specifies
 * and what crawlers expect, even though the body is markdown.
 */

// Matches the sitemap's cadence, so a new article count or a new format shows
// up without a redeploy while Next serves its stored copy for an hour.
export const revalidate = 3600;

export async function GET() {
  // 0 articles: /llms.txt is a map and does not enumerate the news desk. The
  // published count still comes back, which is the one thing the map says
  // about the Brief's size.
  // A rebuild is kept for an hour, so it never starts from this server's
  // remembered copy of the settings, which may predate the admin's save.
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  const [data, membership, boardCost, boardWindow, membershipCost, mockDraftOn, mockBoards] = await Promise.all([
    loadLlmsData(0),
    // The Beacon Plus page is listed only while memberships are on sale.
    loadMembershipSettings(createAdminClient()),
    loadBoardCost().catch(() => null),
    loadAdWindow(new Date(), "ranking-boards"),
    loadMembershipCostOrNull(),
    isMockDraftEnabled().catch(() => false),
    loadMockBoards(),
  ]);
  const body = buildLlmsTxt(data, {
    membershipsOnSale: membership.sales.enabled,
    // The limits are sold only while their sentence exists: equal limits are no benefit.
    boards: boardCost && boardWindow ? { from: boardWindow.state === "before" ? boardWindow.startDate : null } : null,
    membershipCost,
    mockDraftOn,
    mockBoards,
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      // No copy outside Next: the admin saves clear Next's copy with revalidatePath.
      "Cache-Control": "public, max-age=0, must-revalidate",
      "X-Robots-Tag": "all",
    },
  });
}
