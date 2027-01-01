import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { removeMessage } from "@/lib/mock-draft/server/chat";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { messageBody } from "@/app/api/mock-draft/[code]/chat/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/chat/remove
 *
 * Takes a message out of the room. The room owner and chat moderators only.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), messageBody, (caller, body) =>
    removeMessage(caller, code, body.messageId),
  );
}
