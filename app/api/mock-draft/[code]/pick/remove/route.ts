import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { removePick } from "@/lib/mock-draft/server/picks";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { pickNoBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/pick/remove
 *
 * The room owner takes out one pick.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), pickNoBody, (caller, body) => removePick(caller, code, body.pickNo));
}
