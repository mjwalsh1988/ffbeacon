"use client";

import { memo, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { DraftBody } from "./draft-body";
import type { OrderControlProps } from "./order-control";
import type { DraftTurn } from "./reason-line";
import { useAvailableList, type AvailableListInput } from "./use-available-list";
import { NO_READ, type DraftRead } from "./use-draft-read";

/**
 * The Draft view (design spec 6). It stays in the page while another view is open, so the
 * search, the filter and how far the list was opened are kept here. What is drawn is
 * draft-body.tsx, and only while the view is on screen.
 *
 * It is memoized, and the shell hands it the same props until something in them changes, so
 * a chat line or a clock event does not draw it. Out of sight nothing does.
 */

export { AVAILABLE_PLAYERS_ID } from "./draft-body";

export interface DraftViewProps extends Omit<AvailableListInput, "choice"> {
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  turn: DraftTurn;
  /** The pick on the clock, for the confirm step. */
  pickNo: number | null;
  /** The entry being sent to the server, if any. */
  draftingEntryId: string | null;
  /** The server's refusal of a pick, in words. The shell also speaks it. */
  refusal: string | null;
  askBeforeDraft: boolean;
  /** True when the room spoke a line naming the pick of this entry. */
  pickWasRead: (entryId: string) => boolean;
  cpuAutopick: boolean;
  /** Resolve false when the pick was not made. A rejection counts as false. */
  onDraft: (entryId: string) => void | boolean | Promise<boolean | void>;
  queue: readonly string[];
  onQueueChange: (queue: string[]) => void;
  order: Omit<OrderControlProps, "mode">;
  /** The hidden h2, focused when the draft starts while focus was in the lobby. */
  headingRef?: Ref<HTMLHeadingElement>;
  banner?: ReactNode;
  roster?: ReactNode;
  chat?: ReactNode;
  phoneButtons?: ReactNode;
  /** False while another view is open. Nothing is drawn then. */
  shown?: boolean;
  /** From useDraftRead: who is likely gone, what runs thin, and the queue's news. */
  read?: DraftRead;
}

function sameView(a: DraftViewProps, b: DraftViewProps): boolean {
  if (a.shown === false && b.shown === false) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof DraftViewProps>;
  return [...keys].every((key) => Object.is(a[key], b[key]));
}

export const DraftView = memo(function DraftView(props: DraftViewProps) {
  const { turn, mySeat, order, shown = true, read = NO_READ } = props;
  const hasTeam = mySeat !== null && turn.kind !== "watching";
  /**
   * The players "Only likely gone" shows, held from the press. A label changes with each
   * pick, and a row that left with it would take focus to another player's button. So a
   * row goes only when he is drafted. Null while the button is off.
   */
  const [held, setHeld] = useState<ReadonlySet<string> | null>(null);
  const list = useAvailableList({
    ...props,
    choice: order.choice,
    // With nobody marked there is nothing to show only, so everyone is listed.
    only: hasTeam && read.marks.size > 0 ? held : null,
  });

  // Worked out again as the reader's own turn starts.
  const myNextPick = hasTeam && turn.kind === "mine" && read.turn?.onClock ? read.turn.pickNo : null;
  const now = useRef({ marks: read.marks, rows: list.rows });
  now.current = { marks: read.marks, rows: list.rows };
  useEffect(() => {
    if (myNextPick === null) return;
    setHeld((old) => {
      if (!old) return old;
      const next = likelyGone(now.current.marks);
      // The row with focus stays, so the turn never moves it.
      const key = document.activeElement?.getAttribute?.("data-row-id");
      const row = key ? now.current.rows.find((one) => one.key === key) : undefined;
      if (row && old.has(row.entry.entryId)) next.add(row.entry.entryId);
      return next;
    });
  }, [myNextPick]);

  if (!shown) return null;
  return (
    <DraftBody
      {...props}
      list={list}
      onlyGone={held !== null}
      onOnlyGone={(on) => {
        const next = on ? likelyGone(read.marks) : null;
        setHeld(next);
        return next;
      }}
    />
  );
}, sameView);

const likelyGone = (marks: DraftRead["marks"]) =>
  new Set([...marks].flatMap(([id, level]) => (level === "likely" ? [id] : [])));
