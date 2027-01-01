"use client";

import { useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { markCountWords } from "@/lib/mock-draft/pick-marks";
import { MARKS_KEY, useStoredSwitch } from "../visuals/use-stored-switch";
import { BoardList } from "./board-list";
import { BoardTable, type BoardProps } from "./board-table";
import { useVisibleTeams } from "./use-visible-teams";

/** The Board view: heading, layout switch and the tray's slot (design spec 7). */

export type BoardLayout = "board" | "list";

export interface BoardViewHandle {
  /** For the tray's "Back to the board". */
  focusBoard(): void;
}

export interface BoardViewProps extends BoardProps {
  /** The draft tray. Left out on results and for no tray. */
  tray?: ReactNode;
  /** Drawn over the board: the last picks and any run on a position. */
  strip?: ReactNode;
  /** True on a saved draft, which keeps its steals and not its reaches. */
  marksStored?: boolean;
  /** Opens the tray to half if it is closed and focuses its heading. */
  onGoToTray?: () => void;
  /** Controlled layout. Left out, the view keeps its own, starting on Board. */
  layout?: BoardLayout;
  onLayoutChange?: (layout: BoardLayout) => void;
  /** The h2, for focus after someone else changes the screen. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
  handleRef?: Ref<BoardViewHandle>;
}

const LAYOUTS: readonly { id: BoardLayout; label: string }[] = [
  { id: "board", label: "Board" },
  { id: "list", label: "List" },
];

export function BoardView({
  tray,
  strip,
  marks,
  marksStored = false,
  onGoToTray,
  layout: given,
  onLayoutChange,
  headingRef,
  handleRef,
  ...board
}: BoardViewProps) {
  const titleId = useId();
  const [own, setOwn] = useState<BoardLayout>("board");
  const layout = given ?? own;
  const [showMarks, setShowMarks] = useStoredSwitch(MARKS_KEY);
  const shownMarks = showMarks ? marks : undefined;
  const boxRef = useRef<HTMLDivElement>(null);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? ownHeading;

  const teams = board.seats.length;
  const { seen, move } = useVisibleTeams(boxRef, layout === "board", teams);

  useImperativeHandle(
    handleRef,
    () => ({ focusBoard: () => (boxRef.current ?? heading.current)?.focus() }),
    [heading],
  );

  return (
    <section aria-labelledby={titleId}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id={titleId} ref={heading} tabIndex={-1} className="ss-display mr-auto text-[32px] text-ink sm:text-[40px]">
          Draft board
        </h2>
        {Boolean(tray) && (
          <button type="button" className="ss-btn ss-btn-outline ss-btn-sm" onClick={onGoToTray}>
            Go to the draft tray
          </button>
        )}
        {seen && (
          <div role="group" aria-label="Teams in view" className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-muted">{seen.first === seen.last ? `Team ${seen.first} of ${teams}` : `Teams ${seen.first} to ${seen.last} of ${teams}`}</span>
            {/* Never taken away at an end, so focus is not lost. */}
            <span className="inline-flex">
              <button
                type="button"
                className={`ss-seg ${seen.first === 1 ? "opacity-50" : ""}`}
                aria-disabled={seen.first === 1 || undefined}
                onClick={() => move(-1)}
              >
                Previous<span className="sr-only"> teams</span>
              </button>
              <button
                type="button"
                className={`ss-seg ${seen.last === teams ? "opacity-50" : ""}`}
                aria-disabled={seen.last === teams || undefined}
                onClick={() => move(1)}
              >
                Next<span className="sr-only"> teams</span>
              </button>
            </span>
          </div>
        )}
        {marks && (
          <button
            type="button"
            role="switch"
            aria-checked={showMarks}
            className="ss-seg"
            onClick={() => setShowMarks(!showMarks)}
          >
            {marksStored ? "Show steals" : "Show steals and reaches"}
          </button>
        )}
        <div role="group" aria-label="Board layout" className="inline-flex">
          {LAYOUTS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className="ss-seg min-w-16"
              aria-pressed={layout === id}
              onClick={() => {
                setOwn(id);
                onLayoutChange?.(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {strip}
      {shownMarks && (
        <p className="mb-3 text-sm text-ink">
          {markCountWords(shownMarks, { finished: board.onClockPickNo === null, stored: marksStored })}
        </p>
      )}
      {/* Beside the board on a wide screen, under it on any other. */}
      <div className={tray ? "xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start xl:gap-6" : undefined}>
        <div className="min-w-0">
          {layout === "board" ? (
            <BoardTable {...board} marks={shownMarks} boxRef={boxRef} />
          ) : (
            <BoardList {...board} marks={shownMarks} fallbackRef={heading} />
          )}
        </div>
        {tray}
      </div>
    </section>
  );
}
