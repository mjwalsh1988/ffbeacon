/**
 * The public draft card pictures (design spec 2, part A5). Both addresses run this.
 *
 * Anyone with the address may draw one. Nothing keeps a copy, the 404 included, so a
 * card switched off is gone at once. Every "no" is the same 404. A read that failed
 * is a 503.
 */

import { readPublicCard, SHARE_TOKEN } from "@/lib/mock-draft/server/share-card";
import { drawDraftCard, type DraftCardPicture } from "@/lib/mock-draft/server/draw-card";
import { redirectToCanonical, refuseOverPictureLimit } from "@/lib/og/picture-request";

const CACHE = "private, no-store";

function plain(status: 404 | 503): Response {
  return new Response(status === 503 ? "Try again" : "Not found", { status, headers: { "Cache-Control": CACHE } });
}

export async function publicCardPicture(
  request: Request,
  params: Promise<{ token: string }>,
  picture: DraftCardPicture,
): Promise<Response> {
  const { token } = await params;
  if (!SHARE_TOKEN.test(token)) return plain(404);
  const elsewhere = redirectToCanonical(request, "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;
  try {
    const card = await readPublicCard(token);
    return card ? await drawDraftCard(card, picture, CACHE) : plain(404);
  } catch (error) {
    console.error("[mock draft] public card picture failed", error);
    return plain(503);
  }
}
