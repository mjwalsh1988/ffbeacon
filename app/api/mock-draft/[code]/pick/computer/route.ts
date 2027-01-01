import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { letComputerPick } from "@/lib/mock-draft/server/picks";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { pickNoBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/pick/computer
 *
 * The room owner has the computer pick now for the team on the clock.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), pickNoBody, (caller, body) => letComputerPick(caller, code, body), {
    tick: code,
  });
}
