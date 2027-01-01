"use client";

/**
 * Whether the phone navigation drawer is open, shared between the Menu tab in
 * the bottom bar (which opens it) and the drawer itself (which closes it and
 * returns focus to that tab).
 *
 * The left rail and its remembered width are gone: navigation is the masthead
 * on desktop and this drawer on a phone. The file keeps its name so the
 * imports of the app shell stay stable.
 */

import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

type MobileNavState = {
  mobileOpen: boolean;
  setMobileOpen: (next: boolean) => void;
  /** The Menu tab. The drawer returns focus here when it closes. */
  menuTriggerRef: RefObject<HTMLButtonElement | null>;
  /** A mock draft room draws its own bottom bar, so the site's is left out. */
  tabsReplaced: boolean;
  setTabsReplaced: (next: boolean) => void;
};

const MobileNavContext = createContext<MobileNavState | null>(null);

export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [tabsReplaced, setTabsReplaced] = useState(false);
  const value = useMemo(
    () => ({ mobileOpen, setMobileOpen, menuTriggerRef, tabsReplaced, setTabsReplaced }),
    [mobileOpen, tabsReplaced],
  );
  return <MobileNavContext.Provider value={value}>{children}</MobileNavContext.Provider>;
}

export function useMobileNav(): MobileNavState {
  const ctx = useContext(MobileNavContext);
  if (!ctx) {
    throw new Error("useMobileNav must be used inside <MobileNavProvider>");
  }
  return ctx;
}
