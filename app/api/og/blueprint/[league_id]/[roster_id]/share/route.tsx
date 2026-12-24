import { described, loadBlueprintImage, renderPortrait } from "../card";

export const runtime = "nodejs";

/**
 * GET /api/og/blueprint/[league_id]/[roster_id]/share?source=slug
 *
 * The Team Blueprint portrait share card, 1080 wide and as tall as its
 * sections (plan 11.3). The page's Copy image button fetches this one. Reads
 * the stored view only, with the same validation, canonical redirect and
 * placeholders as the preview.
 *
 * Once the Game Plan is part of Beacon Plus the card is served only at the
 * signed address a member gets for their own team (?t=), and each request checks
 * again that they are still a member and it is still their team. Every other
 * request gets the grade alone.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ league_id: string; roster_id: string }> },
) {
  const { league_id, roster_id } = await params;
  const load = await loadBlueprintImage(request, league_id, roster_id, { signedLinks: true });
  if (load.kind === "response") return load.response;
  return described(await renderPortrait(load.card, load.bands, load.cache), load.description);
}
