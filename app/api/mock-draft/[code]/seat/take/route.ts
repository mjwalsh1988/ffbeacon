import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { takeSeat } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { takeSeatBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/seat/take
 *
 * Takes a team. name_needed in the answer means ask for a name and send it again.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), takeSeatBody, (caller, body) => takeSeat(caller, code, body), {
    tick: code,
  });
}
