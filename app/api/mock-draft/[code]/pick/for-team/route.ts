import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { pickForTeam } from "@/lib/mock-draft/server/picks";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { pickBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Computer picks that follow are made after the answer has gone.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/pick/for-team
 *
 * The room owner drafts for the team on the clock, empty or not.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), pickBody, (caller, body) => pickForTeam(caller, code, body), {
    tick: code,
  });
}
