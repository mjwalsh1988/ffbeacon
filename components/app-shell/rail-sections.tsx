"use client";

/**
 * A way for a route to add its own section to the navigation rail.
 *
 * League Pulse is the reason this exists. Once you are inside a league, the
 * five league sections are the navigation you actually want, but they are only
 * knowable from the page, and the rail lives in the layout above it. Rather
 * than give a league its own second rail, the league shell registers its
 * sections here and the one rail grows a "This league" entry at the top,
 * opened to its second level, with every site section still one Back press
 * away.
 *
 * Registration happens in an effect, so the rail paints the site sections first
 * and the league sections arrive with hydration. That ordering is deliberate:
 * the site sections are correct for every route and never need to wait on
 * anything, and the league page renders its own heading and content
 * independently of the rail.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NavNode } from "@/lib/nav-types";
import { useHydrated } from "./use-hydrated";

/** Which row inside a contributed section is the current page. */
export type RailActive = {
  sectionId: string;
  childId: string | null;
  /** The current row one level down, when the current child has rows of its
   *  own (a league job and its sections). */
  grandchildId?: string | null;
} | null;

type RailSectionsState = {
  /** Sections contributed by the current route, prepended to the site tree. */
  extra: NavNode[];
  /** The section to open on arrival, when the route wants one open. */
  openId: string | null;
  /**
   * The current row, when the route knows it better than the URL does. League
   * sections differ by query string (`?tab=teams`), and a pathname match cannot
   * tell those apart, so the league page states which one it is.
   */
  active: RailActive;
  /**
   * True when the route has said it brings no sections of its own, on a path
   * where the sub menu would otherwise hold a place for them (a weekly edition
   * under /brief). The sub menu then holds nothing.
   */
  declined: boolean;
  register: (sections: NavNode[], openId: string | null, active: RailActive) => void;
  decline: () => void;
  clear: () => void;
};

const RailSectionsContext = createContext<RailSectionsState | null>(null);

export function RailSectionsProvider({ children }: { children: ReactNode }) {
  const [extra, setExtra] = useState<NavNode[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [active, setActive] = useState<RailActive>(null);
  const [declined, setDeclined] = useState(false);

  // All three are stable for the life of the provider, because the only things they
  // close over are React's own setters. That is what lets the registrar list
  // them as effect dependencies: rebuilding them on every state change would
  // mean register -> setState -> new identity -> effect re-runs, forever.
  const register = useCallback(
    (sections: NavNode[], nextOpenId: string | null, nextActive: RailActive) => {
      setExtra(sections);
      setOpenId(nextOpenId);
      setActive(nextActive);
      setDeclined(false);
    },
    [],
  );

  const decline = useCallback(() => {
    setExtra([]);
    setOpenId(null);
    setActive(null);
    setDeclined(true);
  }, []);

  const clear = useCallback(() => {
    setExtra([]);
    setOpenId(null);
    setActive(null);
    setDeclined(false);
  }, []);

  const value = useMemo<RailSectionsState>(
    () => ({ extra, openId, active, declined, register, decline, clear }),
    [extra, openId, active, declined, register, decline, clear],
  );

  return (
    <RailSectionsContext.Provider value={value}>{children}</RailSectionsContext.Provider>
  );
}

/**
 * The tree the rail paints: the route's own sections first, then the site's.
 *
 * A contributed section REPLACES a site section with the same id rather than
 * sitting beside it. The Beacon Brief is why: it contributes the same section
 * the site tree already carries, with its categories added as a second level, so
 * without this the rail would list "The Beacon Brief" twice and React would see
 * two children with one key. A league or a draft room contributes an id the site
 * tree does not have, so for those this is a no-op.
 */
export function mergeRailSections(extra: NavNode[], sections: NavNode[]): NavNode[] {
  if (extra.length === 0) return sections;
  const contributed = new Set(extra.map((section) => section.id));
  return [...extra, ...sections.filter((section) => !contributed.has(section.id))];
}

/** What the server renders from: no route has registered anything there. */
const NOTHING_REGISTERED = { extra: [] as NavNode[], openId: null, active: null, declined: false };

/** The state a reader of the context may render from. */
export function visibleRailSections(
  state: RailSectionsState,
  hydrated: boolean,
): RailSectionsState {
  return hydrated ? state : { ...state, ...NOTHING_REGISTERED };
}

/**
 * The registrations, empty until the calling component has hydrated. The page
 * registers its sections from an effect, and the sub menu, the masthead and the
 * phone bar can hydrate after that. Rendering the sections then would not match
 * the server's HTML (React error 418).
 */
export function useRailSections(): RailSectionsState {
  const hydrated = useHydrated();
  const state = useContext(RailSectionsContext) ?? {
    ...NOTHING_REGISTERED,
    register: () => {},
    decline: () => {},
    clear: () => {},
  };
  return visibleRailSections(state, hydrated);
}

/**
 * Drop this inside a route that brings no sections of its own although its path
 * is one where the sub menu waits for some. Renders nothing; the sub menu stops
 * holding an empty place.
 */
export function DeclineRailSections() {
  const { decline, clear } = useRailSections();
  useEffect(() => {
    decline();
  }, [decline]);
  useEffect(() => clear, [clear]);
  return null;
}

/**
 * Drop this anywhere inside a route to contribute its sections to the rail.
 * Renders nothing.
 */
export function RegisterRailSections({
  sections,
  openId = null,
  active = null,
}: {
  sections: NavNode[];
  openId?: string | null;
  active?: RailActive;
}) {
  const { register, clear } = useRailSections();
  // The sections array is rebuilt on every render of the caller, so its
  // identity is not a useful dependency. Its content is, flattened to a string
  // the effect can compare. The labels are in it because a section can be
  // renamed in place: a draft room's section is named for the league, which
  // arrives after the first render. `sections` and `active` are read through refs so
  // they are current without being dependencies.
  const signature = sections
    .map(
      (s) =>
        `${s.id}:${s.href ?? ""}:${s.label}:${(s.children ?? [])
          .map(
            (c) =>
              `${c.id}:${c.href ?? ""}:${c.label}:${(c.children ?? [])
                .map((g) => `${g.id}:${g.href ?? ""}`)
                .join("+")}`,
          )
          .join(",")}`,
    )
    .join("|");
  const activeKey = active
    ? `${active.sectionId}:${active.childId ?? ""}:${active.grandchildId ?? ""}`
    : "";

  const latest = useRef({ sections, active });
  latest.current = { sections, active };

  useEffect(() => {
    const { sections: current, active: currentActive } = latest.current;
    register(current, openId, currentActive);
  }, [signature, openId, activeKey, register]);

  // Clearing is a separate effect so it runs on unmount and nowhere else.
  // Returning it from the register effect meant every re-registration blanked
  // the rail and restored it, which is only invisible because React batches the
  // two. `register` replaces the contributed sections outright rather than
  // appending, so nothing goes stale by not clearing first.
  useEffect(() => clear, [clear]);

  return null;
}
