"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import {
  BOARD_CHOICE_TEXT,
  boardChangeSummary,
  rankerChoiceText,
  BOARD_NOTICE_TEXT,
  type BoardChange,
  type BoardNotice,
} from "@/lib/ranking-boards/board-change";

/**
 * Asked when a board was edited by hand after Beacon Ranker last saved it:
 * which version to keep. Nothing is written to the board until the reader
 * chooses. A question that appears during a run, or changes while open, takes
 * focus on its heading, which is described by the reason.
 * The buttons stay focusable while the choice is saved, so focus is not lost.
 */
export function BoardChangedChoice({
  change,
  notice,
  finishing,
  drewTiers,
  boardHref,
  busy,
  error,
  takeFocus,
  onKeepBoard,
  onKeepRanker,
}: {
  change: BoardChange;
  notice: BoardNotice | null;
  finishing: boolean;
  drewTiers: boolean;
  boardHref: string;
  busy: boolean;
  error: string | null;
  takeFocus: boolean;
  onKeepBoard: () => void;
  onKeepRanker: () => void;
}) {
  const headingId = useId();
  const reasonId = useId();
  const boardTextId = useId();
  const rankerTextId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownMark = useRef<string | null>(null);
  useEffect(() => {
    const opening = shownMark.current === null;
    if (opening ? takeFocus : shownMark.current !== change.boardMark) headingRef.current?.focus();
    shownMark.current = change.boardMark;
  }, [change.boardMark, takeFocus]);
  const summary = boardChangeSummary(change);

  return (
    <section aria-labelledby={headingId} className="ss-section space-y-4">
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        aria-describedby={reasonId}
        className="ss-display text-[clamp(28px,4vw,40px)] text-ink"
      >
        Which version of this board do you want to keep?
      </h2>
      <p id={reasonId} className="text-base text-ink">
        This board was changed by hand after Beacon Ranker last saved it.
        {summary ? ` ${summary}` : ""}
        {notice ? ` ${BOARD_NOTICE_TEXT[notice]}` : ""}
      </p>
      <Link href={boardHref} className="ss-link inline-flex min-h-11 items-center text-sm font-bold">
        Open the board to look first
      </Link>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => !busy && onKeepBoard()}
          aria-disabled={busy}
          aria-describedby={boardTextId}
          className="ss-btn ss-btn-violet"
        >
          Keep my edited board
        </button>
        <p id={boardTextId} className="text-sm text-ink-muted">
          {BOARD_CHOICE_TEXT}
        </p>
      </div>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => !busy && onKeepRanker()}
          aria-disabled={busy}
          aria-describedby={rankerTextId}
          className="ss-btn ss-btn-outline"
        >
          Use Beacon Ranker&apos;s list
        </button>
        <p id={rankerTextId} className="text-sm text-ink-muted">
          {rankerChoiceText(change, { finishing, drewTiers })}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-signal-danger">
          {error}
        </p>
      )}
    </section>
  );
}
