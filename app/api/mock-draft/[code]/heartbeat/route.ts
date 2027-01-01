import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { heartbeat } from "@/lib/mock-draft/server/member-view";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { nothing } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/heartbeat
 *
 * Sent every 30 seconds: marks the member as here and answers with the room's version.
 * A version higher than the browser's own means an event was lost: read the room again.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), nothing, (caller) => heartbeat(caller, code));
}
