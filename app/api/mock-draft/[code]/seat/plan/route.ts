import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { setSeatPlan } from "@/lib/mock-draft/server/seats";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { planBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/seat/plan
 *
 * The room owner sets a computer team's plan in the lobby.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), planBody, (caller, body) => setSeatPlan(caller, code, body));
}
