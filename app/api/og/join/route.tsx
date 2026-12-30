import { renderHeadlineCard } from "@/lib/og/headline-card";
import { redirectToCanonical, refuseOverPictureLimit } from "@/lib/og/picture-request";

export const runtime = "nodejs";

/**
 * GET /api/og/join
 *
 * 1200x630 OG image for the /join Discord invite landing page. Drawn by the
 * shared headline card (lib/og/headline-card.tsx), so it carries the same
 * logo, typeface and layout as every other fixed page.
 *
 * No params, cached aggressively at the edge. A draw that misses the edge cache
 * is rate limited (lib/og/picture-request.ts).
 */
export async function GET(request: Request) {
  const elsewhere = redirectToCanonical(request, "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;
  return renderHeadlineCard({
    eyebrow: "Discord invite",
    headlineTop: "Join the FF Beacon",
    headlineBottom: "Discord community",
    subhead:
      "Fantasy football tools, rankings talk, and trade reactions, built for everyone, including screen readers.",
    footerLeft: "ffbeacon.com/join",
    badge: "#fantasyfootball",
  });
}
