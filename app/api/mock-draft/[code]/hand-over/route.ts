import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { handOverRoom } from "@/lib/mock-draft/server/room-controls";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { namedSeatBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/hand-over
 *
 * Makes the member in a seat the room owner. displayName is the name on the owner's screen.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), namedSeatBody, (caller, body) => handOverRoom(caller, code, body));
}
