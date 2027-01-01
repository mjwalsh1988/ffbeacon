import { publicCardPicture } from "../respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/og/draft-card/[token]/story: the public draft card, 1080 by 1920. */
export function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return publicCardPicture(request, params, "story");
}
