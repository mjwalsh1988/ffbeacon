import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { setOrder } from "@/lib/mock-draft/server/member-view";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { listOrderBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/order
 *
 * The member's own list order. The server decides who may use a ranking board.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), listOrderBody, (caller, body) => setOrder(caller, code, body));
}
