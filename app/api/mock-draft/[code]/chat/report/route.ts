import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { reportMessage } from "@/lib/mock-draft/server/chat";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { reportBody } from "@/app/api/mock-draft/[code]/chat/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/chat/report
 *
 * Reports a message to staff. The person who wrote it is not told.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), reportBody, (caller, body) => reportMessage(caller, code, body));
}
