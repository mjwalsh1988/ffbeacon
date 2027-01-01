import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { makePick } from "@/lib/mock-draft/server/picks";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { pickBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/pick
 *
 * The member drafts for their own team. pickNo is the number their screen showed.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), pickBody, (caller, body) => makePick(caller, code, body), {
    tick: code,
  });
}
