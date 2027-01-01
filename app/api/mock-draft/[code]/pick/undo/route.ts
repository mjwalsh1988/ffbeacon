import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { undoLastPick } from "@/lib/mock-draft/server/picks";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { pickNoBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/pick/undo
 *
 * The room owner takes back the last pick. pickNo is the lastPickNo their screen showed.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), pickNoBody, (caller, body) => undoLastPick(caller, code, body.pickNo));
}
