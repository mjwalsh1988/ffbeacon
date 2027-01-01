import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { muteSender } from "@/lib/mock-draft/server/chat";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { muteBody } from "@/app/api/mock-draft/[code]/chat/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/chat/mute
 *
 * Stops a person from writing in the room, named by one of their messages or by their
 * key in this room. The room owner and chat moderators only.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), muteBody, (caller, body) =>
    muteSender(caller, code, body),
  );
}
