"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { deleteRoom, type DeleteRoomResult } from "@/lib/mock-draft/server/admin-rooms";
import { createAdminClient } from "@/lib/supabase/server";

const PAGE = "/admin/mock-draft/rooms";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Check the admin from the session, then the id, then delete. */
export async function deleteMockDraftRoom(roomId: unknown): Promise<DeleteRoomResult> {
  const { userId } = await requireAdmin(PAGE);
  if (typeof roomId !== "string" || !UUID.test(roomId)) {
    return { ok: false, error: "That room was not recognized. Reload the page." };
  }
  try {
    const result = await deleteRoom(createAdminClient(), roomId, userId);
    revalidatePath(PAGE);
    // The room's chat reports went with it.
    revalidatePath("/admin/mock-draft/reports");
    return result;
  } catch (error) {
    console.error("[admin/mock-draft/rooms] delete failed", error);
    return { ok: false, error: "The room was not deleted. Try again." };
  }
}
