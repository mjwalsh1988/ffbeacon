import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { turnOffShare } from "@/lib/mock-draft/server/share-card";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { nothing } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/share/off
 *
 * Ends the member's public draft card. The old address stops working at once.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), nothing, (caller) => turnOffShare(caller, code));
}
