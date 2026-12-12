"use client";

/**
 * Holds which edition is showing, so the switch in the masthead strip and the
 * one in the phone Menu agree, and so the change is announced once however
 * many switches are on the page.
 *
 * The server passes in the edition it rendered (from the cookie). Switching
 * writes the cookie, flips `data-edition` on the root element, which is what
 * every color variable hangs from, and updates the browser chrome color. No
 * request is made: the next page the reader loads reads the cookie itself.
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  EDITION_COOKIE,
  EDITION_COOKIE_MAX_AGE,
  EDITION_THEME_COLOR,
  otherEdition,
  type Edition,
} from "@/lib/edition";

type EditionState = {
  edition: Edition;
  toggle: () => void;
};

const EditionContext = createContext<EditionState | null>(null);

function applyEdition(edition: Edition) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${EDITION_COOKIE}=${edition}; Path=/; Max-Age=${EDITION_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  document.documentElement.setAttribute("data-edition", edition);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", EDITION_THEME_COLOR[edition]);
}

export function EditionProvider({
  initial,
  children,
}: {
  initial: Edition;
  children: ReactNode;
}) {
  const [edition, setEdition] = useState<Edition>(initial);
  // Empty until the reader switches, so nothing is announced on page load.
  const [announcement, setAnnouncement] = useState("");

  const toggle = useCallback(() => {
    setEdition((current) => {
      const next = otherEdition(current);
      applyEdition(next);
      setAnnouncement(
        next === "day" ? "Day edition is on." : "Night edition is on.",
      );
      return next;
    });
  }, []);

  const value = useMemo(() => ({ edition, toggle }), [edition, toggle]);

  return (
    <EditionContext.Provider value={value}>
      {children}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </EditionContext.Provider>
  );
}

export function useEdition(): EditionState {
  const state = useContext(EditionContext);
  if (!state) {
    throw new Error("useEdition must be used inside EditionProvider");
  }
  return state;
}
