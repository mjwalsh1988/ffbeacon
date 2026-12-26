import { NextResponse } from "next/server";
import { clearBriefArticleCache } from "@/lib/beacon-brief/article-cache";
import { verifyCronRequest } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/brief-cache
 *
 * Drops the saved Brief article and edition list data
 * (lib/beacon-brief/article-cache.ts), for a script that changed articles from
 * outside the site. `Authorization: Bearer <CRON_SECRET>` only, and it takes
 * no parameters.
 */
export async function POST(req: Request) {
  const auth = verifyCronRequest(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  clearBriefArticleCache();
  return NextResponse.json({ cleared: true });
}
