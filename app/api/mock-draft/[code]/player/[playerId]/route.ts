import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readPlayerCard } from "@/lib/mock-draft/server/player-card";
import { handleRead, type RoomRoute } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/[code]/player/[playerId]
 *
 * What the player card adds to the pool entry the browser already has.
 */
export async function GET(req: Request, { params }: RoomRoute<"playerId">) {
  const { code, playerId } = await params;
  return handleRead(req, () => suspendedJson(), (caller) => readPlayerCard(caller, code, playerId));
}
