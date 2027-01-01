import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { turnOnShare } from "@/lib/mock-draft/server/share-card";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { shareBody } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft/[code]/share
 *
 * Makes the member's own draft card public, or saves its name when it already is.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), shareBody, (caller, { name }) => turnOnShare(caller, code, name));
}
