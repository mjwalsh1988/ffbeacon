import { isMockDraftListed } from "@/lib/mock-draft/listed";
import { buildNavTree } from "@/lib/nav-tree";
import { getNavViewer } from "@/lib/nav-viewer";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { SectionSubnav } from "./section-subnav";

/**
 * The server half of the section sub menu. It reads the same navigation tree
 * the masthead does, already cut down to what this viewer can reach, and hands
 * it to the client component that knows the pathname.
 *
 * All three reads are React-cached and shared with the masthead
 * (components/site-header-controls.tsx), so this adds no round trip and the
 * tree is in the payload once. The root layout renders it inside its own
 * Suspense boundary, so the page never waits on it.
 */
export async function SectionSubnavSlot() {
  const [viewer, layout, mockDraftOn] = await Promise.all([
    getNavViewer(),
    loadSiteLayout(),
    isMockDraftListed(),
  ]);
  return <SectionSubnav sections={buildNavTree(viewer, layout, mockDraftOn)} />;
}
