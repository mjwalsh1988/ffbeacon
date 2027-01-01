import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { createRoom } from "@/lib/mock-draft/server/create-room";
import { handleWrite } from "./route-kit";
import { newRoomBody } from "./schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mock-draft
 *
 * Makes a room from the setup form's settings and answers with its share code.
 */
export async function POST(req: Request) {
  return handleWrite(req, () => suspendedJson(), newRoomBody, createRoom);
}
