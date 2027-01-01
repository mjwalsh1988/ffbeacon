"use client";

import { useRef, type RefObject } from "react";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { DraftButton, PlayerNameButton } from "../player-parts";
import { useRoomAnnouncer } from "../room-announcer";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { useMedia } from "../visuals/use-media";
import { canDraft, turnText, type DraftTurn } from "./reason-line";
import { nameOf } from "./use-draft-step";

/** The names side by side where there is room, and one where they would stack. */
const WIDE = "(min-width: 1280px)";
const SHOWN = 3;
/** Two lines of words and one row of names, or one line and the row from sm. */
const BOX = "min-h-[120px] border-l-4 bg-wash p-3 sm:min-h-[96px]";

/** "4 players in your queue may not last to pick 34. Here is the first." */
function countLine(count: number, shown: number, nextPickNo: number | null): string {
  const who = count === 1 ? "1 player" : `${count} players`;
  const rest = count <= shown ? "" : shown === 1 ? " Here is the first." : ` Here are the first ${shown}.`;
  return `${who} in your queue may not last to pick ${nextPickNo}.${rest}`;
}

const QUIET =
  "On your turn, queued players who may not last to your next pick are named here, each with a Draft button.";

/**
 * On the reader's own turn: the queued players who may not last to their next pick, each
 * with a Draft button (design spec 3, 3A.3). The turn message says it aloud, so this is
 * not a live region. The box is there before the turn as well, and is as tall with no name
 * as with three, so the list under it stays still as the turn starts or the queue changes.
 * The queue has the same marks for anyone not named here.
 */
export function RiskLine({
  rows,
  hasTeam,
  nextPickNo,
  turn,
  reasonId,
  draftingEntryId,
  onDraft,
  isOwnRemoval,
  fallbackRef,
}: {
  /** Empty when it is not the reader's turn or nobody is at risk. */
  rows: readonly PoolViewRow[];
  /** False for a watcher, who has no queue. */
  hasTeam: boolean;
  nextPickNo: number | null;
  turn: DraftTurn;
  reasonId: string;
  draftingEntryId: string | null;
  onDraft: (row: PoolViewRow) => void;
  isOwnRemoval: (rowKey: string) => boolean;
  fallbackRef: RefObject<HTMLElement | null>;
}) {
  const announcer = useRoomAnnouncer();
  const boxRef = useRef<HTMLDivElement>(null);
  const first = rows.slice(0, useMedia(WIDE) ? SHOWN : 1);
  useRowFocusKeeper({ containerRef: boxRef, ids: first.map((row) => row.key), fallbackRef, isOwnRemoval, landOn: "name" });
  return (
    <div ref={boxRef}>
      {rows.length === 0 && hasTeam && (
        <div className={`${BOX} flex items-center border-line`}>
          <p className="text-sm text-ink-muted">{QUIET}</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className={`${BOX} border-lamp`}>
          <p className="text-sm font-bold text-ink">
            {countLine(rows.length, first.length, nextPickNo)}
          </p>
          <ul role="list" className="flex gap-x-6">
            {first.map((row) => (
              <li key={row.key} className="mt-1 flex min-w-0 items-center justify-between gap-3 max-sm:flex-1 sm:mt-0">
                <PlayerNameButton entry={row.entry} rowId={row.key} />
                <DraftButton
                  name={nameOf(row)}
                  allowed={canDraft(turn)}
                  busy={draftingEntryId === row.entry.entryId}
                  reasonId={reasonId}
                  onBlocked={() => announcer.polite(turnText(turn))}
                  onPress={() => onDraft(row)}
                  rowId={row.key}
                  className="shrink-0"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
