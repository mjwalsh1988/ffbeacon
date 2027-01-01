import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { renameSeat } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { renameSeatBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/seat/rename
 *
 * Changes the member's own team name or the name they draft under.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), renameSeatBody, (caller, body) => renameSeat(caller, code, body));
}
