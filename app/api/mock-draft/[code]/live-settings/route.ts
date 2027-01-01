import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { changeLiveSettings } from "@/lib/mock-draft/server/room-controls";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { liveSettingsBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/live-settings
 *
 * The room owner changes the timer, computer picking or computer speed while paused.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), liveSettingsBody, (caller, body) => changeLiveSettings(caller, code, body));
}
