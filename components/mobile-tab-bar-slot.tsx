import { getNavViewer } from "@/lib/nav-viewer";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { homeNavLabel } from "@/lib/cockpit/home-label";
import { MobileTabBar } from "@/components/mobile-tab-bar";

/**
 * The server half of the phone's bottom bar (CK-T134). It works out what the
 * Home tab is called for this reader and hands that to the client bar.
 *
 * Two reads and nothing else: who the viewer is and the site layout. Both are
 * React-cached and already made by the header in the same render
 * (components/site-header-controls.tsx), so this adds no round trip.
 *
 * Async, so the root layout renders it inside its own Suspense boundary whose
 * fallback is the plain bar. The layout body awaits nothing for it, and a
 * signed-out reader's bar is the same before and after.
 */
export async function MobileTabBarSlot() {
  try {
    const [viewer, layout] = await Promise.all([
      getNavViewer(),
      loadSiteLayout(),
    ]);
    return (
      <MobileTabBar
        homeLabel={homeNavLabel(
          viewer.isAuthenticated,
          layout.cockpit.memberHome,
        )}
        leagueJobs={layout.cockpit.leagueJobs}
        guest={!viewer.isAuthenticated}
      />
    );
  } catch {
    // A read that failed is no reason to lose the bar: the default label.
    return <MobileTabBar />;
  }
}
