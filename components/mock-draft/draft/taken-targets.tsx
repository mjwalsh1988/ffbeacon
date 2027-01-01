"use client";

import { useRef, type RefObject } from "react";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { QueueButton } from "../player-parts";
import { useRoomAnnouncer } from "../room-announcer";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { nameOf } from "./use-draft-step";
import type { TakenTarget } from "./use-draft-read";

/**
 * Queued players another team just took, each with the next best at the position (design
 * spec 3, 3A.3). Each goes once every team has had a pick since. Their own list, so the queue's
 * buttons never belong to a player who is gone.
 */
export function TakenTargets({
  taken,
  rows,
  queue,
  onToggleQueue,
  fallbackRef,
  pickWasRead,
}: {
  taken: readonly TakenTarget[];
  /** Every remaining row. */
  rows: readonly PoolViewRow[];
  queue: readonly string[];
  onToggleQueue: (row: PoolViewRow) => void;
  fallbackRef: RefObject<HTMLElement | null>;
  /** When false for a next best drafted from under focus, he is named aloud here. */
  pickWasRead: (entryId: string) => boolean;
}) {
  const announcer = useRoomAnnouncer();
  /** Every next best shown, as he is gone from the props by the time he is named. */
  const names = useRef(new Map<string, { key: string; name: string; entryId: string }>());
  const boxRef = useRef<HTMLDivElement>(null);
  const items = taken.map((target) => {
    const next = rows.reduce<PoolViewRow | null>((best, row) => {
      if (row.entry.kind !== "player" || row.entry.position !== target.position) return best;
      const rank = best?.entry.kind === "player" ? best.entry.overallRank : Infinity;
      return row.entry.overallRank < rank ? row : best;
    }, null);
    return { target, next, rowId: next && `taken-${target.entryId}-${next.key}` };
  });
  for (const { next, rowId } of items) {
    if (next && rowId) names.current.set(rowId, { key: next.key, name: nameOf(next), entryId: next.entry.entryId });
  }
  useRowFocusKeeper({
    containerRef: boxRef,
    ids: items.flatMap(({ rowId }) => rowId ?? []),
    fallbackRef,
    // The next name has no control to land on, so a second press never queues someone else.
    landOn: "name",
    onRowGone: (rowId) => {
      const was = names.current.get(rowId);
      if (!was || rows.some((row) => row.key === was.key) || pickWasRead(was.entryId)) return;
      announcer.polite(`${was.name} was just drafted.`);
    },
  });
  return (
    <div ref={boxRef}>
      {items.length > 0 && (
        <ul role="list" aria-label="Just taken from your queue">
          {items.map(({ target, next, rowId }) => (
            <li key={target.entryId} className="border-b border-line-soft py-2 text-sm">
              <s className="font-bold text-ink-muted">{target.name}</s>{" "}
              <span className="text-ink">{target.line}</span>
              {next && rowId && (
                <div key={rowId} className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-ink-muted">
                    {`Next best ${target.position}: ${nameOf(next)}`}
                  </span>
                  <QueueButton
                    name={nameOf(next)}
                    queued={queue.includes(next.entry.entryId)}
                    onToggle={() => onToggleQueue(next)}
                    rowId={rowId}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
