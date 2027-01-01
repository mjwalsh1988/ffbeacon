import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { tickRoom } from "@/lib/mock-draft/server/advance";
import { handleWrite, type RoomRoute } from "@/app/api/mock-draft/route-kit";
import { nothing } from "@/app/api/mock-draft/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// tickRoom starts no new pick after 20 seconds.
export const maxDuration = 60;

/**
 * POST /api/mock-draft/[code]/tick
 *
 * Sent when a browser's countdown reaches zero. The server checks its own clock, so an
 * early one does nothing.
 */
export async function POST(req: Request, { params }: RoomRoute) {
  const { code } = await params;
  return handleWrite(req, () => suspendedJson(), nothing, (caller) => tickRoom(caller, code));
}
