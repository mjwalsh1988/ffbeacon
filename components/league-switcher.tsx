"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, ChevronDown, Search } from "lucide-react";
import { LeagueLogo } from "@/components/league-logo";
import type { DraftJobState } from "@/components/league-shell/draft-job";
import { humanizeLeagueStatus } from "@/lib/league-status";
import { leagueSwitchHref } from "@/lib/league-links";
import {
  viewerLinkUsername,
  type SleeperViewer,
} from "@/lib/sleeper-handle/types";

/**
 * One row in the switcher list. Mirrors the subset of a Sleeper league the
 * dropdown needs to render and link out. Defined here (not in the data lib)
 * so the lib can type-import it without pulling this client module into a
 * server bundle.
 */
export type SwitcherLeague = {
  sleeperLeagueId: string;
  name: string;
  status: string | null;
  totalRosters: number | null;
  season: string;
  /** Sleeper's avatar id, straight off the live payload. Null for the many
   *  leagues that never set one; the logo renders its placeholder. */
  avatar: string | null;
  /** Sleeper's settings.leg and settings.type, for the Open link by time of
   *  year. Optional: absent reads as no week and a redraft league. */
  leg?: number | null;
  leagueType?: number | null;
  /** Sleeper's draft_id, for the Draft job of a league waiting to draft. */
  draftId?: string | null;
};

/**
 * In-view league switcher for the deep view. Lists the *other* leagues the
 * originally-searched Sleeper user belongs to (same season) so they can hop
 * between leagues without bouncing back to /tools/league-pulse for a fresh
 * search. Each entry navigates to that league's deep view, forwarding the same
 * ?username=/?name= the entry point uses so the team chips default correctly
 * and the title is right on first paint.
 *
 * Two presentations:
 * - Mobile (< sm): a labeled native <select> (iOS wheel, Android list) and an
 *   "Open league" button.
 * - Desktop (>= sm): a custom disclosure dropdown (button + aria-controls
 *   region) with a filter textbox for users in many leagues. Escape closes and
 *   restores focus to the trigger; an outside click closes silently.
 *
 * THE MOBILE PICKER SHOWS NO LOGO, AND THAT IS DELIBERATE. A native <option>
 * cannot carry an image, and the native picker is here precisely because it IS
 * the accessibility feature on a phone: the platform wheel, the platform
 * keyboard behavior, the platform screen reader. Swapping it for a styled list
 * to gain a decorative image would trade a real affordance for a picture. This
 * is the one place on the site where a league list shows a logo at one
 * breakpoint and not another (D12), and nothing a reader can ACT on is missing:
 * every league's name is in both presentations.
 *
 * The desktop panel is PORTALED to document.body and positioned fixed against
 * the trigger, rather than being absolutely positioned inside the trigger's
 * container. Every deep-view surface wraps its actions in
 * `<header class="relative overflow-hidden">` (the overflow contains the
 * decorative beacon hairline), and an absolutely positioned panel inside that
 * header gets clipped to the header's ~93px height: the label and filter box
 * showed, and the entire league list was cut off. Portaling makes the panel
 * immune to any ancestor's overflow, now or later. Because a portal leaves
 * the panel at the end of <body>, the keydown handler stitches the Tab order
 * back: Tab off the last league continues from the trigger, Shift+Tab off the
 * first control returns to it, and either one closes the panel.
 */
export function LeagueSwitcher({
  leagues,
  viewer,
  phaseLinks = false,
  draft = "none",
}: {
  /** The league jobs switch. With it on, entries go to the league's default
   *  section. */
  phaseLinks?: boolean;
  /** Whether leagues have the Draft job (site-wide, see draft-job.ts). */
  draft?: DraftJobState;
  leagues: SwitcherLeague[];
  /** Who the page is acting for. Names the list, and decides whether the row
   *  hrefs carry `?username=` (only for a reader who arrived on one). */
  viewer: SleeperViewer | null;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(leagues[0]?.sleeperLeagueId ?? "");
  const selectId = useId();
  const panelId = useId();
  const listLabelId = useId();

  const showFilter = leagues.length > 6;
  // Panel geometry, measured from the trigger. Null until the first measure so
  // the portal never paints in the wrong place for a frame.
  const [anchor, setAnchor] = useState<{
    top: number;
    right: number;
    maxHeight: number;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return leagues;
    return leagues.filter((l) => l.name.toLowerCase().includes(q));
  }, [leagues, query]);

  /**
   * Anchor the fixed panel under the trigger, clamped to the viewport. Returns
   * false when the trigger has scrolled out of view, which tells the caller to
   * close: a menu still floating after its button has gone is worse than no
   * menu, and the deep-view header does not stick.
   */
  const measure = useCallback((): boolean => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return true;
    if (rect.bottom < 0 || rect.top > window.innerHeight) return false;

    const GAP = 8;
    const MARGIN = 16;
    const top = rect.bottom + GAP;
    setAnchor({
      top,
      right: Math.max(MARGIN, window.innerWidth - rect.right),
      // Never run off the bottom of the screen; the list scrolls instead.
      maxHeight: Math.max(160, window.innerHeight - top - MARGIN),
    });
    return true;
  }, []);

  useEffect(() => {
    if (!open) return;
    measure();

    const onViewportChange = (event: Event) => {
      // Capture-phase scroll sees EVERY scroll on the page, including the
      // league list's own overflow container. Scrolling the list must not move
      // or close the panel it lives in.
      if (event.type === "scroll" && panelRef.current?.contains(event.target as Node)) {
        return;
      }
      if (!measure()) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    // Move focus into the panel on open: the filter input when present,
    // otherwise the first league link.
    const raf = requestAnimationFrame(() => {
      if (inputRef.current) inputRef.current.focus();
      else panelRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    });
    const onDocClick = (e: MouseEvent) => {
      if (
        !triggerRef.current?.contains(e.target as Node) &&
        !panelRef.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      // The panel is portaled to the end of <body>, so the browser's own Tab
      // order would run from the last league straight off the page footer.
      // Stitch it back to where it sits visually: Shift+Tab off the first
      // control returns to the trigger, and Tab off the last one closes the
      // panel and continues from the trigger, so the next stop is whatever
      // follows the trigger on the page.
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (!e.shiftKey && active === last) {
        // Move focus to the trigger WITHOUT preventing the default: the
        // browser then performs the Tab from the trigger, landing on the
        // next control after it in document order.
        triggerRef.current?.focus();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (leagues.length === 0) return null;

  // Only a reader who arrived on ?username= carries it onward. A reader on
  // their own saved identity hops between leagues on clean URLs and still
  // lands on their own team, because the deep view matches the Sleeper user
  // id their saved identity carries.
  const linkUsername = viewerLinkUsername(viewer);

  // With the league jobs switch on, every reader lands on the league's default
  // section. With it off, on the Teams tab.
  const hrefFor = (l: SwitcherLeague): string =>
    leagueSwitchHref(l, linkUsername, phaseLinks, draft);

  // Shared trigger visual so mobile and desktop look identical.
  const triggerClasses =
    "ss-seg gap-1.5";

  return (
    <>
      {/* Phone: a labeled native picker and a button. Choosing does nothing
          until the button (or Enter) is pressed, so arrowing through the
          options never leaves the page (WCAG 3.2.2). */}
      {/* `contents` lets the field and the button sit in the masthead's own
          action row, so Open league lines up with Copy link and Save. */}
      <form
        className="contents sm:hidden"
        onSubmit={(e) => {
          e.preventDefault();
          const target = leagues.find((l) => l.sleeperLeagueId === picked) ?? leagues[0];
          // A full load, like the links below (see league-open-link.tsx).
          window.location.assign(hrefFor(target));
        }}
      >
        <label htmlFor={selectId} className="ss-field-label mb-0 w-full sm:hidden">
          Switch league
        </label>
        {/* The browser's own arrow and corners are replaced, so the field is
            as square as every other control. The list itself is the phone's. */}
        <span className="relative block w-full sm:hidden">
          <select
            id={selectId}
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
            className="ss-field min-w-0 appearance-none truncate !pr-10"
          >
            {leagues.map((l) => (
              <option key={l.sleeperLeagueId} value={l.sleeperLeagueId}>
                {l.name}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
          />
        </span>
        <button type="submit" className={`${triggerClasses} min-h-12 flex-1 sm:hidden`}>
          Open league
        </button>
      </form>

      {/* Desktop: custom disclosure dropdown. */}
      <div className="relative hidden sm:block">
        <button
          ref={triggerRef}
          type="button"
          // A disclosure, not a menu: the panel holds a filter box and plain
          // links, so aria-haspopup (which promises menu semantics) is wrong.
          // aria-controls is set only while the panel exists to point at.
          aria-expanded={open}
          aria-controls={open && anchor ? panelId : undefined}
          onClick={() => setOpen((p) => !p)}
          className={`${triggerClasses} transition-colors hover:border-accent/60 hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus`}
        >
          <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
          <span>Switch league</span>
          <ChevronDown
            aria-hidden="true"
            className={`h-3.5 w-3.5 text-ink-subtle transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>

        {open &&
          anchor &&
          createPortal(
          <div
            ref={panelRef}
            id={panelId}
            style={{ top: anchor.top, right: anchor.right, maxHeight: anchor.maxHeight }}
            className="fixed z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden border border-line bg-ground"
          >
            <div className="shrink-0 border-b border-line p-3">
              <p id={listLabelId} className="mb-2 text-xs text-ink-muted">
                {viewer ? (
                  <>
                    Other leagues for{" "}
                    <span className="font-medium text-ink">
                      @{viewer.username}
                    </span>
                  </>
                ) : (
                  "Your other leagues"
                )}
              </p>
              {showFilter && (
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
                  />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter leagues"
                    aria-label="Filter leagues by name"
                    className="w-full border border-line bg-ground py-2 pl-8 pr-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  />
                </div>
              )}
            </div>
            {/* The panel's own maxHeight bounds the list, so this scrolls
                within whatever space the viewport actually leaves. */}
            <ul
              role="list"
              aria-labelledby={listLabelId}
              className="min-h-0 flex-1 overflow-y-auto py-1"
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-sm text-ink-muted">
                  No leagues match "{query}".
                </li>
              ) : (
                filtered.map((l) => (
                  <li key={l.sleeperLeagueId}>
                    {/* A plain anchor: it loads the page (league-open-link.tsx).
                        Nothing closes the panel on click, because removing a
                        link while it is being followed cancels the load. */}
                    <a
                      href={hrefFor(l)}
                      className="flex items-center gap-2.5 px-3 py-2.5 hover:bg-wash focus:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                    >
                      <LeagueLogo avatarId={l.avatar} name={l.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">
                          {l.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-subtle">
                          {l.season}, {l.totalRosters ?? "?"} teams
                          {l.status ? `, ${humanizeLeagueStatus(l.status)}` : ""}
                        </span>
                      </span>
                    </a>
                  </li>
                ))
              )}
            </ul>
          </div>,
            document.body,
          )}
      </div>
    </>
  );
}
