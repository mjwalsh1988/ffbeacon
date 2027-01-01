"use client";

import { useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { markCountWords } from "@/lib/mock-draft/pick-marks";
import type { TrayState } from "@/lib/mock-draft/tray-layout";
import { MARKS_KEY, useStoredSwitch } from "../visuals/use-stored-switch";
import { BoardList } from "./board-list";
import { BoardTable, type BoardProps } from "./board-table";
import { useVisibleTeams } from "./use-visible-teams";

/** The Board view: heading, layout switch and the tray's slot (design spec 7). */

export type BoardLayout = "board" | "list";

export interface BoardViewHandle {
  /** For the tray's "Back to the board". */
  focusBoard(): void;
  /** Scrolls the page until the tray stands right under what is fixed at the top. */
  showTray(): void;
}

export interface BoardViewProps extends BoardProps {
  /** The draft tray. Left out on results and for no tray. */
  tray?: ReactNode;
  /** Where the tray stands. Left out with no tray. */
  trayState?: TrayState;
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

/** The board keeps its round column and three teams, 472 px, beside any side tray. */
function trayGrid(state: TrayState | undefined): string | undefined {
  if (state?.place !== "side") return undefined;
  const columns = state.wide
    ? "grid-cols-[minmax(0,1fr)_min(760px,calc(100%_-_496px))]"
    : state.narrow
      ? "grid-cols-[minmax(0,1fr)_400px]"
      : "grid-cols-[minmax(0,1fr)_500px]";
  return `grid items-start gap-6 ${columns}`;
}

/**
 * In a maximized room a side tray starts beside the heading, not under it, so on a laptop it is
 * in view with no scrolling (design spec 4, 11.3). The view is then the grid, and the box around
 * the board and the tray has no box of its own. The board is in the last row, which takes any
 * height the tray needs.
 */
function maximizedGrid(state: TrayState | undefined): string | undefined {
  if (state?.place !== "side") return undefined;
  const columns = state.wide
    ? "room-max:grid-cols-[minmax(0,1fr)_min(760px,calc(100%_-_496px))]"
    : state.narrow
      ? "room-max:grid-cols-[minmax(0,1fr)_400px]"
      : "room-max:grid-cols-[minmax(0,1fr)_500px]";
  return `room-max:grid room-max:grid-rows-[repeat(8,auto)_1fr] room-max:items-start room-max:gap-x-6 ${columns}`;
}
const MAXIMIZED_BOX =
  "room-max:contents room-max:[&>:first-child]:col-start-1 room-max:[&>:first-child]:row-start-9 room-max:[&>:last-child]:col-start-2 room-max:[&>:last-child]:row-[1/10]";

/** The clock band and the view links, which stay at the top of the screen. */
function stickyHeight(): number {
  const { style } = document.documentElement;
  return ["--md-band-h", "--md-links-h"].reduce(
    (sum, name) => sum + (parseFloat(style.getPropertyValue?.(name) ?? "") || 0),
    0,
  );
}

export function BoardView({
  tray,
  trayState,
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
  const trayBoxRef = useRef<HTMLDivElement>(null);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? ownHeading;

  const phone = trayState?.place === "phone";
  const beside = Boolean(tray) && trayState?.place === "side";
  const teams = board.seats.length;
  const { seen, move } = useVisibleTeams(boxRef, layout === "board", teams);

  useImperativeHandle(
    handleRef,
    () => ({
      focusBoard: () => (boxRef.current ?? heading.current)?.focus(),
      showTray: () => {
        const around = trayBoxRef.current;
        // Maximized, the box around both has no place of its own, and the tray does.
        const box = around?.getClientRects?.().length === 0 ? (around.lastElementChild ?? around) : around;
        const top = box?.getBoundingClientRect?.().top;
        // Already past the top of the box: the tray is sticky and in full view.
        if (!box || top === undefined || top <= stickyHeight() - (phone ? 24 : 0)) return;
        const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        box.scrollIntoView?.({ block: "start", behavior: still ? "auto" : "smooth" });
      },
    }),
    [heading, phone],
  );

  return (
    <section aria-labelledby={titleId} className={beside ? maximizedGrid(trayState) : undefined}>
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
      {/* The tray is beside the board or under it. Only the class changes, so it stays the same element. */}
      <div
        ref={trayBoxRef}
        // With the page's scroll padding, which is the clock band and the view links, this is
        // where a side tray sticks. A phone tray fills the screen up to the band itself, and has
        // 24 px over it in the box.
        className={tray ? `${phone ? "-scroll-mt-8" : "scroll-mt-2"} ${trayGrid(trayState) ?? ""} ${beside ? MAXIMIZED_BOX : ""}`.trim() : undefined}
      >
        <div className={layout === "list" ? "min-w-0 room-max:max-w-wide" : "min-w-0"}>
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
