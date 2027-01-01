import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { sendMessage } from "@/lib/mock-draft/server/chat";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { sendBody } from "@/app/api/mock-draft/[code]/chat/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/chat
 *
 * Sends a message. The browser makes the message id, so a retry saves it once.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), sendBody, (caller, body) => sendMessage(caller, code, body));
}
