import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { unmuteSender } from "@/lib/mock-draft/server/chat";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { muteBody } from "@/app/api/mock-draft/[code]/chat/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/chat/unmute
 *
 * Lets a muted person write in the room again, named by one of their messages or by
 * their key in this room. The room owner and chat moderators only.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), muteBody, (caller, body) =>
    unmuteSender(caller, code, body),
  );
}
