import { publicCardPicture } from "./respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/og/draft-card/[token]: the public draft card, 1200 by 630. */
export function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return publicCardPicture(request, params, "wide");
}
