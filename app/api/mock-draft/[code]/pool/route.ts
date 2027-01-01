import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readRoomPool } from "@/lib/mock-draft/server/read-room";
import { handleRead, type RoomRoute } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/[code]/pool
 *
 * The frozen player list, the same for everyone in the room. Only while a draft is on.
 */
export async function GET(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleRead(req, () => suspendedJson(), (caller) => readRoomPool(caller, code));
}
