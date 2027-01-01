import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { editLobby } from "@/lib/mock-draft/server/create-room";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { roomSettingsBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/settings
 *
 * The room owner changes any room setting in the lobby.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), roomSettingsBody, (caller, body) => editLobby(caller, code, body));
}
