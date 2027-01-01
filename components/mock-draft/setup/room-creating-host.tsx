"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { RoomAnnouncerProvider } from "../room-announcer";
import { RoomCreating } from "./room-creating";
import {
  clearCreationNote,
  endCreation,
  reachStep,
  readCreation,
  readCreationOnServer,
  readRun,
  ROOM_LOADING_HEADING,
  watchCreation,
} from "./room-creation";

/**
 * Sits around every mock draft page. While a new room is made it draws the loading
 * page and hides the page underneath, which stays mounted: the form keeps its
 * choices, and the room page reads its room out of sight. Hidden content is not
 * read out, so there is one h1 at a time.
 */

const SETUP_PATH = "/mock-draft/new";

export function RoomCreatingHost({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(watchCreation, readCreation, readCreationOnServer);
  const pathname = usePathname();
  const page = useRef<HTMLDivElement>(null);
  /** Set when the loading page goes, so focus does not fall to the body. */
  const focusNext = useRef(false);
  const { phase, shown, code } = state;
  const arrived = code !== null && pathname === `/mock-draft/${code}`;

  // Leaving the mock draft pages altogether ends it.
  useEffect(() => () => endCreation(), []);

  // Any page but the form and the new room ends it too.
  useEffect(() => {
    if (phase !== "idle" && pathname !== SETUP_PATH && !arrived) endCreation();
  }, [phase, pathname, arrived]);

  // The lobby, or a notice in its place, has a heading of its own.
  useEffect(() => {
    const box = page.current;
    if (phase === "idle" || !arrived || !box) return;
    // The room page beat the loading page, so it is not drawn just before the lobby.
    if (!readCreation().shown) {
      clearCreationNote();
      endCreation();
      return;
    }
    reachStep(readRun(), "lobby");
    const look = () => {
      const heading = box.querySelector("h1");
      if (!heading || heading.textContent === ROOM_LOADING_HEADING) return;
      focusNext.current = true;
      clearCreationNote();
      endCreation();
    };
    const watch = new MutationObserver(look);
    watch.observe(box, { childList: true, subtree: true, characterData: true });
    look();
    return () => watch.disconnect();
  }, [phase, arrived]);

  useEffect(() => {
    if (shown || !focusNext.current) return;
    focusNext.current = false;
    // The form's own words for a failure, and otherwise the heading.
    const target =
      page.current?.querySelector<HTMLElement>('[role="group"][aria-labelledby$="-problem"]') ??
      page.current?.querySelector<HTMLElement>("h1");
    if (!target) return;
    target.setAttribute("tabindex", "-1");
    target.focus();
  }, [shown]);

  return (
    <>
      {shown && (
        <RoomAnnouncerProvider>
          {/*
            The hidden page stays mounted and keeps its own main with this id. This
            one comes first, so the skip link reaches the one on screen.
          */}
          <main id="main">
            <RoomCreating
              state={state}
              onRetry={() => page.current?.querySelector("form")?.requestSubmit()}
              onBack={() => {
                focusNext.current = true;
                endCreation();
              }}
            />
          </main>
        </RoomAnnouncerProvider>
      )}
      <div ref={page} hidden={shown} className={shown ? undefined : "contents"}>
        {children}
      </div>
    </>
  );
}
