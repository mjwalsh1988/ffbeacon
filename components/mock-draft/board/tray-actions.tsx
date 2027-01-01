"use client";

import type { GoneLevel } from "@/lib/mock-draft/gone-before";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { nameOf } from "../draft/use-draft-step";
import { DraftButton, NotYetButton, QueueButton } from "../player-parts";

/** Draft and Queue on one line, the same width on every row, for a card, the table and the queue. */

export interface TrayActionsProps {
  row: PoolViewRow;
  queued: boolean;
  /** The reader has a team, so there is a queue to add to. */
  canQueue: boolean;
  /** The rookie pick that has to go before this one. */
  blockedBy: string | undefined;
  /** The id of the line that says so. */
  lineId: string;
  word: "Draft" | "Choose";
  allowed: boolean;
  busy: boolean;
  reasonId: string;
  onDraft: (row: PoolViewRow) => void;
  onBlocked: () => void;
  onToggleQueue: (row: PoolViewRow) => void;
  onNotYet: (blockedBy: string) => void;
}

/** One player in the tray. The handlers must be the same function each time, as rows are memoized. */
export interface TrayItemProps extends TrayActionsProps {
  /** Whether he may be gone before the reader's next pick. */
  mark: GoneLevel | undefined;
  /** False for a watcher, who has no buttons. */
  actions: boolean;
}

export function TrayActions({
  row,
  queued,
  canQueue,
  blockedBy,
  lineId,
  word,
  allowed,
  busy,
  reasonId,
  onDraft,
  onBlocked,
  onToggleQueue,
  onNotYet,
}: TrayActionsProps) {
  const name = nameOf(row);
  return (
    <div data-tray-actions="" className="ml-auto flex shrink-0 gap-1.5">
      {row.draftable ? (
        <>
          <DraftButton
            name={name}
            word={word}
            allowed={allowed}
            busy={busy}
            reasonId={reasonId}
            onBlocked={onBlocked}
            onPress={() => onDraft(row)}
            rowId={row.key}
            className="w-[76px] !px-1"
          />
          {canQueue && (
            <QueueButton
              name={name}
              queued={queued}
              onToggle={() => onToggleQueue(row)}
              rowId={row.key}
              className="w-[98px] !px-2"
            />
          )}
        </>
      ) : (
        <NotYetButton
          name={name}
          describedBy={blockedBy ? lineId : undefined}
          onPress={() => {
            if (blockedBy) onNotYet(blockedBy);
          }}
          rowId={row.key}
          className={canQueue ? "w-[180px]" : "w-[76px] !px-1"}
        />
      )}
    </div>
  );
}
