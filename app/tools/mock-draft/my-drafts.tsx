"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { callRoomApi, type ApiResult } from "@/lib/mock-draft/room-api";
import type { MyRoom, MyRooms } from "@/lib/mock-draft/server/my-rooms";
import { RoomRow } from "./room-row";

/**
 * "Your mock drafts" (design spec section 16): the member's open rooms, then their
 * latest finished ones. The browser asks for it, so a slow or failed read never
 * holds up the page, and a failed read never reads as "none".
 */

function statusWords(answer: ApiResult<MyRooms> | null, count: number): string {
  if (!answer) return "Loading your mock drafts.";
  if (!answer.ok) {
    // These two sentences are written for a change, and this only reads.
    const generic = answer.code === "failed" || answer.code === "no_answer";
    return `Your mock drafts did not load. ${generic ? "Check your connection and try again." : answer.message}`;
  }
  return count === 0 ? "You have no mock drafts yet." : "";
}

export function MyDrafts() {
  const heading = useRef<HTMLHeadingElement>(null);
  const [answer, setAnswer] = useState<ApiResult<MyRooms> | null>(null);
  const load = useCallback(async () => setAnswer(await callRoomApi<MyRooms>("/mine")), []);
  useEffect(() => void load(), [load]);

  const all: MyRoom[] = answer?.ok ? [...answer.data.open, ...answer.data.finished] : [];
  // The room that waits for the reader goes first. The rest keep their order.
  const rooms = [...all.filter((room) => room.myTurn), ...all.filter((room) => !room.myTurn)];
  const status = statusWords(answer, rooms.length);

  function retry() {
    // The button goes away, so focus needs somewhere to be.
    heading.current?.focus();
    setAnswer(null);
    void load();
  }

  return (
    <section aria-labelledby="mock-mine">
      <h2 id="mock-mine" ref={heading} tabIndex={-1} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Your mock drafts
      </h2>
      {/* While it loads the held rows are the sight of it, and the words take no room. */}
      <p role="status" className={!answer ? "sr-only" : status ? "mt-4 text-ink-muted" : undefined}>
        {status}
      </p>
      {/* Three rows are held while it loads, taller on a phone where the details wrap. */}
      {!answer && (
        <div aria-hidden="true" className="mt-4 border-t border-line">
          {[1, 2, 3].map((row) => (
            <div key={row} className="flex h-[149px] sm:h-[101px] items-center gap-4 border-b border-line-soft">
              <span className="h-16 w-16 shrink-0 bg-wash" />
              <span className="h-6 w-1/2 max-w-sm bg-wash" />
            </div>
          ))}
        </div>
      )}
      {answer && !answer.ok && (
        <button type="button" onClick={retry} className="ss-btn ss-btn-outline mt-4">
          Try again
        </button>
      )}
      {rooms.length > 0 && (
        <ul role="list" aria-labelledby="mock-mine" className="mt-4 border-t border-line">
          {rooms.map((room) => (
            <RoomRow key={room.code} room={room} />
          ))}
        </ul>
      )}
      {answer?.ok && answer.data.moreOpen && (
        <p className="mt-3 text-sm text-ink-muted">Only your latest open drafts are listed.</p>
      )}
      {answer?.ok && answer.data.moreFinished && (
        <p className="mt-3 text-sm text-ink-muted">Only your latest finished drafts are listed.</p>
      )}
    </section>
  );
}
