import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { orderSeats } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { seatOrderBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/seat/order
 *
 * The room owner sets the team order in the lobby.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), seatOrderBody, (caller, body) => orderSeats(caller, code, body.from));
}
