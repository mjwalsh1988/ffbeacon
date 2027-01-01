import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { readMemberAvatar } from "@/lib/mock-draft/server/member-card";
import { handlePicture, type RoomRoute } from "@/app/api/mock-draft/route-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mock-draft/[code]/member/[seatOrKey]/avatar
 *
 * The member's picture. The address holds no account id, and the file is read here
 * because its storage path does.
 */
export async function GET(req: Request, { params }: RoomRoute<"seatOrKey">) {
  const { code, seatOrKey } = await params;
  return handlePicture(req, () => suspendedJson(), (caller) => readMemberAvatar(caller, code, seatOrKey));
}
