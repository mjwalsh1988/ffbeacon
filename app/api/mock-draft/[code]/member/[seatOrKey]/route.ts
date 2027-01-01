import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readMemberCard } from "@/lib/mock-draft/server/member-card";
import { handleRead, type RoomRoute } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/[code]/member/[seatOrKey]
 *
 * The member card. Asked for by seat number, or by the room's own key for a watcher.
 */
export async function GET(req: Request, { params }: RoomRoute<"seatOrKey">) {
  const { code, seatOrKey } = await params;
  return handleRead(req, () => suspendedJson(), (caller) => readMemberCard(caller, code, seatOrKey));
}
