import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { openSeat } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { namedSeatBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/seat/open
 *
 * The room owner gives a person's team to the computer.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), namedSeatBody, (caller, body) => openSeat(caller, code, body), {
    tick: code,
  });
}
