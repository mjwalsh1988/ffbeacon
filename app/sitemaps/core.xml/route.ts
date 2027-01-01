import {
  loadSitemapSection,
  renderUrlSet,
  xmlResponse,
} from "@/lib/sitemap/sections";

/** Home, rankings, tools, guides, and the Brief's index and filter pages. */
export const revalidate = 3600;

/**
 * No outside cache may keep it: saving the mock draft switch clears Next's own
 * copy, and nothing can clear one held elsewhere.
 */
const CACHE = "public, max-age=0, must-revalidate";

export async function GET() {
  return xmlResponse(renderUrlSet(await loadSitemapSection("core")), CACHE);
}
