import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readBoardChoices } from "@/lib/mock-draft/server/board-choices";
import { handleRead } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/boards
 *
 * The member's own ranking boards and the ones staff offer, for the board picker in
 * the setup form and in a room. Rooms have ten character codes, so none is "boards".
 */
export async function GET(req: Request) {
  return handleRead(req, () => suspendedJson(), (caller) => readBoardChoices(caller));
}
