import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { startRoom } from "@/lib/mock-draft/server/start-room";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { nothing } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 120;

/**
 * POST /api/mock-draft/[code]/start
 *
 * The room owner starts the draft. Building the player list takes a while.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), nothing, (caller) => startRoom(caller, code), {
    tick: code,
  });
}
