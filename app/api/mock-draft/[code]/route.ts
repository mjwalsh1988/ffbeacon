import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readRoom } from "@/lib/mock-draft/server/read-room";
import { handleRead, type RoomRoute } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/[code]
 *
 * The whole room as this member may see it. The first read is also how they join.
 */
export async function GET(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleRead(req, () => suspendedJson(), (caller) => readRoom(caller, code));
}
