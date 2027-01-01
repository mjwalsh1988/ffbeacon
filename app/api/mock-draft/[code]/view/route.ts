import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { setViewSettings } from "@/lib/mock-draft/server/member-view";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { viewSettingsBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/view
 *
 * The member's own announcement settings and tray size.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), viewSettingsBody, (caller, body) => setViewSettings(caller, code, body));
}
