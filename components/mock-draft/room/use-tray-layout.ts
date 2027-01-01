"use client";

import { useCallback, useRef, useState } from "react";
import { saveTrayLayoutAction } from "@/app/mock-draft/actions";
import {
  TRAY_DESKTOP,
  TRAY_LARGE,
  TRAY_MIN_HEIGHT,
  TRAY_TABLET,
  trayState,
  type TrayLayout,
  type TrayState,
} from "@/lib/mock-draft/tray-layout";
import { useRoomAnnouncer } from "../room-announcer";
import { useMedia } from "../visuals/use-media";

/**
 * Where the reader keeps the draft tray, saved for their account (design spec 4, 2.4). A
 * press changes the screen at once and then saves. Saves never overlap, and only the newest
 * choice is sent after one. A choice that was not saved stays on screen, and is said once.
 */

export const TRAY_NOT_SAVED =
  "Your tray choice was not saved. It stays this way until you leave this page.";

/**
 * The last choice saved in this tab, and whose it is. Going back to a room can bring back page
 * data from before the change, so a room that member opens later starts from this.
 */
let lastSaved: { memberId: string; layout: TrayLayout } | null = null;
/** For tests, which share this module. */
export const forgetTrayLayout = () => {
  lastSaved = null;
};

export interface TrayLayoutChoice {
  layout: TrayLayout;
  /** Shown in the tray until a later save works. */
  problem: string | null;
  change: (change: Partial<TrayLayout>) => void;
}

/** One member for the life of the hook: the room is a new one when the account changes. */
export function useTrayLayout(given: TrayLayout, memberId: string): TrayLayoutChoice {
  const announcer = useRoomAnnouncer();
  const [initial] = useState(() => (lastSaved?.memberId === memberId ? lastSaved.layout : given));
  const [layout, setLayout] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const wanted = useRef(initial);
  /** What the server holds. Null after a failure, as an answer can be lost after the write. */
  const saved = useRef<TrayLayout | null>(initial);
  const sending = useRef(false);
  const told = useRef(false);

  const change = useCallback(
    async (next: Partial<TrayLayout>) => {
      wanted.current = { ...wanted.current, ...next };
      setLayout(wanted.current);
      if (sending.current) return;
      sending.current = true;
      for (;;) {
        const target = wanted.current;
        const known = saved.current;
        const send = {
          ...(known?.dock === target.dock ? {} : { dock: target.dock }),
          ...(known?.wide === target.wide ? {} : { wide: target.wide }),
        };
        if (Object.keys(send).length === 0) break;
        const ok = await saveTrayLayoutAction(send).then(
          (answer) => answer.ok,
          () => false,
        );
        saved.current = ok ? target : null;
        if (ok) {
          lastSaved = { memberId, layout: target };
          told.current = false;
          setProblem(null);
        } else if (wanted.current === target) {
          setProblem(TRAY_NOT_SAVED);
          if (!told.current) announcer.polite(TRAY_NOT_SAVED);
          told.current = true;
          break;
        }
      }
      sending.current = false;
    },
    [announcer, memberId],
  );

  return { layout, problem, change };
}

/** The look for this choice on this screen. The same object until the look changes. */
export function useTrayState(layout: TrayLayout): TrayState {
  const tablet = useMedia(`(min-width: ${TRAY_TABLET}px)`);
  const desktop = useMedia(`(min-width: ${TRAY_DESKTOP}px)`);
  const large = useMedia(`(min-width: ${TRAY_LARGE}px)`);
  const tall = useMedia(`(min-height: ${TRAY_MIN_HEIGHT}px)`);
  return trayState(layout, {
    width: large ? TRAY_LARGE : desktop ? TRAY_DESKTOP : tablet ? TRAY_TABLET : 0,
    height: tall ? TRAY_MIN_HEIGHT : 0,
  });
}
