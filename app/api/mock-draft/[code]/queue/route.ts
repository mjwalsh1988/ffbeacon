import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { setQueue } from "@/lib/mock-draft/server/member-view";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { queueBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/queue
 *
 * The member's own queue, as a whole list. Adding, removing and moving all send it.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), queueBody, (caller, body) => setQueue(caller, code, body.queue));
}
