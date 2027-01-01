"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { SpokenChatItem, SpokenKind, SpokenLine } from "@/lib/mock-draft/announce-lines";
import { createAnnouncerQueue, type AnnouncerQueue } from "@/lib/mock-draft/announce-queue";

/**
 * The one voice of a mock draft room (design spec 13.1).
 *
 * The provider holds the queue and draws the room's own outlet, so it survives a
 * view change. Every dialog draws an AnnouncerOutlet of its own as its first
 * child, and only the newest outlet gets text: some screen readers ignore a live
 * region outside an aria-modal dialog. No mock draft component writes its own
 * aria-live, role="status" or role="alert" for room news.
 */

export interface RoomAnnouncer {
  polite(text: string): void;
  assertive(text: string): void;
  /** Lines from lib/mock-draft/announce-lines.ts, with their queue rules. */
  say(lines: readonly SpokenLine[]): void;
  /** A polite line the reader asked for, ahead of anything waiting. */
  now(text: string): void;
  /** Takes waiting lines of these kinds out, when the reader turns them off. */
  drop(kinds: readonly SpokenKind[]): void;
  /** Takes removed or muted chat messages out of what is still waiting. */
  dropChat(test: (item: SpokenChatItem) => boolean): void;
}

const QueueContext = createContext<AnnouncerQueue | null>(null);

function useQueue(): AnnouncerQueue {
  const queue = useContext(QueueContext);
  if (!queue) throw new Error("A RoomAnnouncerProvider is needed above this component.");
  return queue;
}

export function useRoomAnnouncer(): RoomAnnouncer {
  const queue = useQueue();
  return useMemo(
    () => ({
      polite: (text) => queue.say([{ channel: "polite", kind: "notice", text }]),
      assertive: (text) => queue.say([{ channel: "assertive", kind: "notice", text }]),
      say: (lines) => queue.say(lines),
      now: (text) => queue.sayNow({ channel: "polite", kind: "notice", text }),
      drop: (kinds) => queue.drop(kinds),
      dropChat: (test) => queue.dropChat(test),
    }),
    [queue],
  );
}

/** Two nodes per channel, taken in turn, so the same words are read again. */
type Region = { slot: 0 | 1; text: string };

const EMPTY: Region = { slot: 0, text: "" };

/** Long enough for any line to have been read out. */
const CLEAR_MS = 14_000;

/** An old line must not stay on the page to be found again later. */
function useClearing(region: Region, set: (next: Region) => void) {
  useEffect(() => {
    if (!region.text) return;
    const timer = setTimeout(() => set({ slot: region.slot, text: "" }), CLEAR_MS);
    return () => clearTimeout(timer);
  }, [region, set]);
}

export function AnnouncerOutlet() {
  const queue = useQueue();
  const [polite, setPolite] = useState<Region>(EMPTY);
  const [assertive, setAssertive] = useState<Region>(EMPTY);

  useClearing(polite, setPolite);
  useClearing(assertive, setAssertive);

  useEffect(
    () =>
      queue.addOutlet((channel, text) => {
        const set = channel === "polite" ? setPolite : setAssertive;
        set((last) => ({ slot: last.slot === 0 ? 1 : 0, text }));
      }),
    [queue],
  );

  return (
    <div className="sr-only">
      {(["polite", "assertive"] as const).map((channel) => {
        const region = channel === "polite" ? polite : assertive;
        return [0, 1].map((slot) => (
          <div key={`${channel}-${slot}`} aria-live={channel} aria-atomic="true">
            {region.slot === slot ? region.text : ""}
          </div>
        ));
      })}
    </div>
  );
}

export function RoomAnnouncerProvider({ children }: { children: ReactNode }) {
  const [queue] = useState(createAnnouncerQueue);
  useEffect(() => () => queue.stop(), [queue]);

  return (
    <QueueContext.Provider value={queue}>
      <AnnouncerOutlet />
      {children}
    </QueueContext.Provider>
  );
}
