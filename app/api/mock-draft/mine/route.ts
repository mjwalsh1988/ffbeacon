import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readMyRooms } from "@/lib/mock-draft/server/my-rooms";
import { handleRead } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/mine
 *
 * The rooms the member owns or has a team in, for the landing page. Rooms have ten
 * character codes, so none is "mine".
 */
export async function GET(req: Request) {
  return handleRead(req, () => suspendedJson(), (caller) => readMyRooms(caller));
}
