import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { setAutopick } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { autopickBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/seat/autopick
 *
 * The room owner sets it for any team. A member may only switch their own off.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), autopickBody, (caller, body) => setAutopick(caller, code, body), {
    tick: code,
  });
}
