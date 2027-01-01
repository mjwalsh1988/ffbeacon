"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { removeFromQueue, type PoolViewRow } from "@/lib/mock-draft/orderings";
import { TakenTargets } from "../draft/taken-targets";
import type { TakenTarget } from "../draft/use-draft-read";
import { nameOf } from "../draft/use-draft-step";
import { EntryPhoto, PlayerNameButton } from "../player-parts";
import { useRoomAnnouncer } from "../room-announcer";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { GoneMark } from "../visuals/gone-mark";
import { TrayActions, type TrayItemProps } from "./tray-actions";

/** The reader's queue in the tray (design spec 4, 1.6). Its order is changed on the Draft view. */
export function TrayQueue({
  queued,
  rows,
  taken,
  itemProps,
  onQueueChange,
  onToggleTaken,
  fallbackRef,
  isOwnRemoval,
  onRowGone,
  pickWasRead,
}: {
  /** The queued players still on the board, first pick first. */
  queued: readonly PoolViewRow[];
  /** Every remaining row. */
  rows: readonly PoolViewRow[];
  taken: readonly TakenTarget[];
  itemProps: (row: PoolViewRow) => TrayItemProps;
  onQueueChange: (queue: string[]) => void;
  /** From the line under a taken player. */
  onToggleTaken: (row: PoolViewRow) => void;
  /** Takes focus when a drafted row leaves nothing to give it to. */
  fallbackRef: RefObject<HTMLElement | null>;
  isOwnRemoval: (key: string) => boolean;
  onRowGone: (key: string) => void;
  pickWasRead: (entryId: string) => boolean;
}) {
  const announcer = useRoomAnnouncer();
  const listRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** The row to focus after the reader took one off. A null key is the heading. */
  const [refocus, setRefocus] = useState<{ key: string | null } | null>(null);
  const keys = queued.map((row) => row.key);
  const keeper = useRowFocusKeeper({ containerRef: listRef, ids: keys, fallbackRef, isOwnRemoval, onRowGone });

  useEffect(() => {
    if (!refocus) return;
    const next = refocus.key
      ? listRef.current?.querySelector<HTMLElement>(`[data-row-id="${refocus.key}"][data-row-control="queue"]`)
      : null;
    (next ?? headingRef.current)?.focus();
    setRefocus(null);
  }, [refocus]);

  const remove = (row: PoolViewRow) => {
    const at = keys.indexOf(row.key);
    const left = keys.filter((key) => key !== row.key);
    keeper.ignore(row.key);
    onQueueChange(
      removeFromQueue(
        queued.map((one) => one.entry.entryId),
        row.entry.entryId,
      ),
    );
    setRefocus({ key: left[Math.min(at, left.length - 1)] ?? null });
    announcer.polite(`${nameOf(row)} removed from your queue.`);
  };

  return (
    <div className="min-w-0 space-y-2">
      <h4 ref={headingRef} tabIndex={-1} className="ss-display border-b border-line pb-2 text-2xl text-ink">
        Your queue
      </h4>
      {queued.length > 1 && (
        <p className="text-xs text-ink-muted">To change the order, use your queue on the Draft view.</p>
      )}
      <div ref={listRef}>
        {queued.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Your queue is empty. Use the Queue button on a player to line him up.
          </p>
        ) : (
          <ol role="list">
            {queued.map((row, index) => {
              const item = itemProps(row);
              return (
                <li key={row.key} className="flex min-h-[60px] items-center gap-2 border-b border-line-soft py-1.5">
                  <span className="ss-fig w-6 shrink-0 text-sm font-bold text-ink">{index + 1}</span>
                  <EntryPhoto entry={row.entry} size={28} />
                  <div className="min-w-0 flex-1">
                    <PlayerNameButton entry={row.entry} rowId={row.key} className="inline-flex items-center" />
                    {item.mark && (
                      <div>
                        <GoneMark level={item.mark} />
                      </div>
                    )}
                  </div>
                  <TrayActions {...item} queued onToggleQueue={remove} />
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <TakenTargets
        taken={taken}
        rows={rows}
        queue={queued.map((row) => row.entry.entryId)}
        onToggleQueue={onToggleTaken}
        pickWasRead={pickWasRead}
        fallbackRef={fallbackRef}
      />
    </div>
  );
}
