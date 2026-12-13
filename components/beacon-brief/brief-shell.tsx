import type { ReactNode } from "react";
import { PageBody } from "@/components/app-shell/page-body";
import { MobileNavDock, type DockMenu } from "@/components/mobile-nav-dock";
import type { SidebarCategory } from "@/lib/beacon-brief-feed";

/**
 * The two-column frame every Beacon Brief surface renders inside: the listing
 * pages and the articles themselves.
 *
 * From xl the filter rail sits on the right and follows you down the page, the
 * way the League Pulse and player-profile rails do, capped at the viewport and
 * scrolling inside itself because it is longer than one. The content takes the
 * rest of the width.
 *
 * Below xl the rail collapses into the site's docking bar: one control,
 * Filter, opening a sheet of the same rail markup, so the links stay real,
 * tappable navigation. The Brief's categories are the section sub menu, which
 * is on the page at every width. THE BAR FOLLOWS YOU DOWN. See
 * components/mobile-nav-dock.tsx, which owns the docking, the sheets, the focus
 * handling, and closing on navigation.
 *
 * `sidebar` is rendered server-side and passed in as a node, so the same markup
 * serves the desktop rail and the sheet. Server component: the only client code
 * it renders is the dock.
 */
export function BriefShell({
  sidebar,
  categories,
  activeCategorySlug = null,
  activeFilterLabel = null,
  isIndex = false,
  children,
}: {
  sidebar: ReactNode;
  /** The Brief's categories, for the Browse menu on the docking bar. */
  categories: SidebarCategory[];
  /** The category being viewed, when one is. */
  activeCategorySlug?: string | null;
  /**
   * The written name of the player, team, or tag being viewed, when one is.
   * Shown on the Filter control so the bar says "Ja'Marr Chase" rather than a
   * generic word while you are inside his coverage.
   */
  activeFilterLabel?: string | null;
  /** True on /brief itself, where "All articles" is the current page. */
  isIndex?: boolean;
  children: ReactNode;
}) {
  // The categories are the section sub menu at every width (a sticky row
  // below lg, a sidebar from lg; see components/app-shell/section-subnav.tsx),
  // so the dock carries the one thing that is not there: the filter rail.
  void isIndex;
  // The words the old Browse control showed ("Browse", then the category or
  // "All articles") stay on the page as a plain label above the Filter
  // control. A player, team, or tag view spans every category, so "All
  // articles" is the honest reading there, not a category name.
  const activeCategory = categories.find((c) => c.slug === activeCategorySlug) ?? null;
  const currentCategoryLabel = activeCategory?.name ?? "All articles";
  const menus: DockMenu[] = [
    {
      key: "filter",
      eyebrow: "Filter",
      currentLabel: activeFilterLabel ?? "Players and teams",
      heading: "Filter by player, team, or tag",
      summary: "Everything written about one player, team, or topic",
      icon: "sliders",
      content: sidebar,
    },
  ];

  return (
    <PageBody>
      <div className="grid gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <p className="ss-label mb-3 text-ink-muted">
            Browse <span className="text-ink">{currentCategoryLabel}</span>
          </p>
          <MobileNavDock menus={menus} hideAboveClass="xl:hidden" className="mb-6" />
          {children}
        </div>

        {/* The rail. Hidden below xl, where the Filter sheet carries the same
            markup, because rendering both at once would put two copies of every
            filter link and every heading id in the document. */}
        <aside
          aria-label="Beacon Brief filters"
          // Focusable so the scroll inside it is reachable from the keyboard.
          tabIndex={0}
          className="ss-scroll hidden xl:sticky xl:top-0 xl:block xl:max-h-[100dvh] xl:self-start xl:overflow-y-auto xl:pr-1"
        >
          {sidebar}
        </aside>
      </div>
    </PageBody>
  );
}
