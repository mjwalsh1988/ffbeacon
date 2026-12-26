"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { GuideErrorBoundary } from "./guide-error-boundary";
import { resolveGuidePageKey } from "@/lib/guide/registry";
import {
  setSignalGuideAvailable,
  subscribeToSignalGuideOpen,
} from "@/lib/guide/open-guide";
import type { GuidePageContent } from "@/lib/guide/types";

// The guide panel (search, the FAQ/terms accordions, the submit-a-question
// form) is its own chunk rather than riding along in the root layout, because
// most readers on most pages never open it. It is included in the tree only
// once `primed` or `panelOpen` is true below, so a reader who never touches
// the trigger never fetches it. It only renders after the client has fetched
// the page's content, so it is never server rendered.
//
// A function, because a lazy component keeps a failed download for good:
// trying again needs a new one.
const createGuidePanel = () =>
  lazy(() => import("./guide-panel").then((mod) => ({ default: mod.GuidePanel })));

/**
 * Stand-in for the panel while its chunk is still loading. Only ever shown
 * while `panelOpen` is true (see the `Suspense` fallback below, which is null
 * while merely primed), sized to match GuidePanel's own dialog frame so
 * nothing shifts when the real panel takes its place.
 */
function GuideLoadingFallback() {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-busy="true"
      // A dialog needs a name. Without one this is announced as an unnamed
      // dialog for however long the chunk takes, and the sr-only text below is
      // its content rather than its label. The real GuidePanel names itself, so
      // this only has to hold the name steady across the swap.
      aria-label="Signal Guide"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ground/80 sm:items-stretch sm:justify-end"
    >
      <div className="flex h-[85vh] w-full max-w-2xl items-center justify-center border border-line bg-ground text-ink sm:h-full sm:max-w-md sm:border-y-0 sm:border-r-0">
        <span className="sr-only">Loading the Signal Guide</span>
      </div>
    </div>
  );
}

/**
 * Site-wide Signal Guide launcher. Mounted once in the root layout.
 *
 * On every navigation it resolves the current pathname to a guide page_key and
 * fetches that page's published content. The floating "?" button only renders
 * when the page actually has published entries, so a page with no guide content
 * shows nothing at all (per the product rule). Anchored bottom-LEFT so it never
 * collides with the Discord CTA (bottom-right).
 */
export function SignalGuideMount() {
  const pathname = usePathname();
  const [content, setContent] = useState<GuidePageContent | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  /**
   * The entry a deep link asked for, and a nonce so asking for the SAME entry
   * twice still counts as a new request. Without the nonce, a reader who
   * opened the guide at Positional WAR, closed it, and pressed the same
   * control again would pass an unchanged prop and the panel would open at
   * the top.
   */
  const [focusRequest, setFocusRequest] = useState<{ heading: string | null; nonce: number } | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement>(null);

  // True from the first sign of intent (hover, focus, touch, or an actual
  // open) onward, for THIS page. Only once this is true does GuidePanel enter
  // the tree at all, which is what defers its chunk: a reader who never comes
  // near the trigger never fetches it.
  const [primed, setPrimed] = useState(false);
  const warm = useCallback(() => setPrimed(true), []);

  const [panel, setPanel] = useState(() => ({ Component: createGuidePanel(), attempt: 0 }));
  /** True when a panel the reader asked to open could not be loaded. */
  const [loadFailed, setLoadFailed] = useState(false);
  const GuidePanel = panel.Component;

  const onPanelError = () => {
    setPanel((p) => ({ Component: createGuidePanel(), attempt: p.attempt + 1 }));
    setPrimed(false);
    // A panel only warmed by hover or focus fails without a word.
    if (panelOpen) {
      setPanelOpen(false);
      setLoadFailed(true);
    }
  };

  const openPanel = () => {
    setLoadFailed(false);
    warm();
    setFocusRequest(null);
    setPanelOpen(true);
  };

  useEffect(() => {
    const pageKey = pathname ? resolveGuidePageKey(pathname) : null;
    // Reset on navigation so the previous page's button never lingers.
    setContent(null);
    setPanelOpen(false);
    setFocusRequest(null);
    setPrimed(false);
    setLoadFailed(false);
    setSignalGuideAvailable(false);
    if (!pageKey) return;

    let canceled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/guide/${pageKey}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<GuidePageContent> & {
          page: GuidePageContent["page"] | null;
        };
        if (canceled) return;
        if (
          data.page &&
          ((data.questions?.length ?? 0) > 0 || (data.terms?.length ?? 0) > 0)
        ) {
          setContent({
            page: data.page,
            questions: data.questions ?? [],
            terms: data.terms ?? [],
          });
          // Publish availability so an in-page control ("What is Positional
          // WAR?") can render as a real opener rather than a link away.
          setSignalGuideAvailable(true);
        }
      } catch {
        // Network error or aborted navigation: leave the button hidden.
      }
    })();

    return () => {
      canceled = true;
      controller.abort();
    };
  }, [pathname]);

  // Deep-link requests from anywhere on the page. Registered for as long as
  // the mount lives, and the availability flag is cleared on unmount so a
  // caller never believes an opener exists when none does.
  useEffect(() => {
    const unsubscribe = subscribeToSignalGuideOpen((request) => {
      setLoadFailed(false);
      warm();
      setFocusRequest(request);
      setPanelOpen(true);
    });
    return () => {
      unsubscribe();
      setSignalGuideAvailable(false);
    };
    // warm is a stable useCallback([]), so this still subscribes once per mount.
  }, [warm]);

  if (!content) return null;

  return (
    <>
      {/* Fixed to the viewport and pinned bottom-left. Below lg the five-tab
          bar (components/mobile-tab-bar.tsx) is fixed to the bottom, 56 px plus
          its 3 px rule plus the safe-area inset, so the button sits above it.
          The Discord bubble sits bottom-right, away from this one. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(56px+3px+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-end justify-start gap-2 px-4 pb-4 sm:px-6 lg:bottom-0 lg:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          ref={triggerRef}
          type="button"
          onClick={openPanel}
          onPointerEnter={warm}
          onFocus={warm}
          onTouchStart={warm}
          aria-haspopup="dialog"
          aria-expanded={panelOpen}
          aria-label={`Open the Signal Guide for ${content.page.title}: help and definitions for this page`}
          className="ss-btn ss-btn-outline ss-btn-sm pointer-events-auto bg-ground"
        >
          Guide
        </button>
        {loadFailed && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 border border-line bg-ground px-3 py-1 text-sm text-ink">
            <p role="alert">The guide could not load.</p>
            <button
              type="button"
              onClick={() => {
                // This button is about to go, and the panel returns focus to
                // whatever had it when it opened.
                triggerRef.current?.focus();
                // The entry a link asked for is kept.
                setLoadFailed(false);
                warm();
                setPanelOpen(true);
              }}
              className="ss-btn ss-btn-outline ss-btn-sm"
            >
              Try again
            </button>
          </div>
        )}
      </div>

      {(primed || panelOpen) && (
        // The fallback is null while merely primed (nothing should appear
        // before a real open), and only becomes the reserved-height, aria-busy
        // placeholder once panelOpen is actually true.
        <GuideErrorBoundary key={panel.attempt} onError={onPanelError}>
          <Suspense fallback={panelOpen ? <GuideLoadingFallback /> : null}>
            <GuidePanel
              open={panelOpen}
              onClose={() => setPanelOpen(false)}
              content={content}
              focusHeading={focusRequest?.heading ?? null}
              focusNonce={focusRequest?.nonce ?? 0}
            />
          </Suspense>
        </GuideErrorBoundary>
      )}
    </>
  );
}
