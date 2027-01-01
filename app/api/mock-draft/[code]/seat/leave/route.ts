import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { leaveSeat } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { nothing } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/seat/leave
 *
 * Gives up the member's own team.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), nothing, (caller) => leaveSeat(caller, code), {
    tick: code,
  });
}
