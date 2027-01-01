"use client";

import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { addToQueue, removeFromQueue, type PoolViewRow } from "@/lib/mock-draft/orderings";
import { GONE_EXPLAINER } from "@/lib/mock-draft/gone-before";
import { rookiePickNumber } from "@/lib/mock-draft/stat-words";
import { ListFilters } from "../draft/list-filters";
import { OrderControl, type OrderControlProps } from "../draft/order-control";
import { ReasonLine, canDraft, turnText, type DraftTurn } from "../draft/reason-line";
import {
  skippedBoardLine,
  useAvailableList,
  type AvailableListInput,
} from "../draft/use-available-list";
import { SupplyStrip } from "../draft/supply-strip";
import { TakenTargets } from "../draft/taken-targets";
import { NO_READ, type DraftRead } from "../draft/use-draft-read";
import { nameOf, useDraftStep } from "../draft/use-draft-step";
import { DraftButton, EntryPhoto, PlayerNameButton } from "../player-parts";
import { useRoomAnnouncer } from "../room-announcer";
import { useLatestCallback } from "../use-latest-callback";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { GoneMark } from "../visuals/gone-mark";
import { DOCKED_TRAY, useMedia } from "../visuals/use-media";
import { TrayRow } from "./tray-row";

/**
 * The tray on the Board view: the member's own list and queue, so they can draft without
 * leaving the board (design spec 7.3, plan 12.10). It is a labeled region, not a dialog.
 * On a wide screen it is a column beside the board and always open. Below that it sits at
 * the foot of the board and is one short row until the member opens it, on their own turn
 * too, so it never covers the board without being asked (design spec 3, F1 to F4).
 */

export type TrayStop = "collapsed" | "half" | "tall";

const STOPS: readonly TrayStop[] = ["collapsed", "half", "tall"];
const SPOKEN: Record<TrayStop, string> = {
  collapsed: "Tray closed.",
  half: "Tray half open.",
  tall: "Tray fully open.",
};
/** Under half the screen, heading included, so the pick on the clock stays in view. */
const HALF = "min(40dvh, 400px)";
const HEIGHT: Record<TrayStop, string | undefined> = {
  collapsed: undefined,
  half: HALF,
  tall: `max(${HALF}, min(var(--md-tray-cap, 100dvh), calc(100dvh - var(--md-band-h, 0px) - var(--tab-bar-h, 0px) - 96px)))`,
};
/** Beside the board: under the clock band and the view links. */
const DOCK_TOP = "calc(var(--md-band-h, 0px) + 64px)";
const DOCK_HEIGHT = "calc(100dvh - var(--md-band-h, 0px) - 80px)";
/** The tallest a fully open tray gets from lg up. */
const WIDE_CAP = 640;
const SHORT_SCREEN = "(max-height: 479px)";
/** A drag shorter than this, in pixels, is a tap and changes nothing. */
const DRAG_MIN = 12;
const SMALL = "ss-btn ss-btn-outline ss-btn-sm";
const PAD_TRAY = "calc(var(--tab-bar-h, 0px) + var(--md-tray-h, 0px) + 8px)";
/** With focus inside the tray, padding for it would scroll the board instead. */
const PAD_BAR = "calc(var(--tab-bar-h, 0px) + 8px)";

/** The stop whose height is closest to the height a drag asked for. */
export function nearestStop(height: number, heights: Record<TrayStop, number>): TrayStop {
  return STOPS.reduce((best, stop) =>
    Math.abs(heights[stop] - height) < Math.abs(heights[best] - height) ? stop : best,
  );
}

export interface DraftTrayProps extends Omit<AvailableListInput, "choice"> {
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  turn: DraftTurn;
  /** The team on the clock. Null when no team is. */
  onClockName: string | null;
  /** The pick on the clock, for the confirm step. */
  pickNo: number | null;
  /** The entry being sent to the server, if any. */
  draftingEntryId: string | null;
  /** The server's refusal of a pick, in words. The shell also speaks it. */
  refusal: string | null;
  askBeforeDraft: boolean;
  /** True when the room spoke a line naming the pick of this entry. */
  pickWasRead: (entryId: string) => boolean;
  /** Resolve false when the pick was not made. A rejection counts as false. */
  onDraft: (entryId: string) => void | boolean | Promise<boolean | void>;
  queue: readonly string[];
  order: Omit<OrderControlProps, "mode">;
  /** The saved stop. Null when the member never chose one. */
  stop: TrayStop | null;
  onStopChange: (stop: TrayStop) => void;
  /** Focuses the board's scroll box, or its h2 in the list layout. */
  onBackToBoard: () => void;
  /** The tray's h3, for "Go to the draft tray". */
  headingRef?: RefObject<HTMLHeadingElement | null>;
  /** The "picking for a team" banner. */
  banner?: ReactNode;
  onQueueChange?: (queue: string[]) => void;
  /** From useDraftRead. */
  read?: DraftRead;
}

/** Writes how much of the screen the tray covers, for scrolling a focused control clear of it. */
function useTrayHeight(ref: RefObject<HTMLElement | null>, docked: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      // Beside the board, or under 480 px of height where it is not sticky, it covers nothing.
      const clear = docked || window.matchMedia?.(SHORT_SCREEN).matches;
      root.style.setProperty("--md-tray-h", `${clear ? 0 : (ref.current?.offsetHeight ?? 0)}px`);
    };
    const onFocusIn = (event: Event) => {
      const inside = ref.current?.contains(event.target as Node);
      root.style.scrollPaddingBottom = inside ? PAD_BAR : PAD_TRAY;
    };
    root.style.scrollPaddingBottom = PAD_TRAY;
    measure();
    document.addEventListener("focusin", onFocusIn);
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (ref.current) observer?.observe(ref.current);
    return () => {
      observer?.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("resize", measure);
      root.style.scrollPaddingBottom = "";
      root.style.setProperty("--md-tray-h", "0px");
    };
  }, [ref, docked]);
}

/** Memoized, so an event that changes none of its props does not draw it. */
export const DraftTray = memo(function DraftTray(props: DraftTrayProps) {
  const { turn, queue, mySeat, draftingEntryId, order, read = NO_READ } = props;
  const announcer = useRoomAnnouncer();
  const list = useAvailableList({ ...props, choice: order.choice });
  const id = useId();
  const titleId = `${id}-title`;
  const reasonId = `${id}-reason`;
  const stateId = `${id}-state`;
  const bodyId = `${id}-body`;
  const ppgId = `${id}-ppg`;
  const sectionRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const headingRef = props.headingRef ?? ownHeading;
  const listRef = useRef<HTMLDivElement>(null);
  const queueRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragFrom = useRef<number | null>(null);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const docked = useMedia(DOCKED_TRAY);

  const watching = turn.kind === "watching";
  const hasTeam = mySeat !== null && !watching;
  const finished = turn.kind === "finished";
  // A finished draft leaves nothing to open.
  const stop: TrayStop = finished ? "collapsed" : (props.stop ?? "collapsed");
  const collapsed = finished || (!docked && stop === "collapsed");
  /** Open and resize are for the tray at the foot of the board. */
  const moves = !docked && !finished;
  const queued = queue.flatMap((entryId) => {
    const row = list.rows.find((r) => r.draftable && r.entry.entryId === entryId);
    return row ? [row] : [];
  });

  useTrayHeight(sectionRef, docked);

  // A closed tray has nothing in its body, so focus inside it moves up to the heading first.
  const [drawn, setDrawn] = useState(!collapsed);
  useLayoutEffect(() => {
    if (collapsed && bodyRef.current?.contains(document.activeElement)) headingRef.current?.focus();
    setDrawn(!collapsed);
  }, [collapsed, headingRef]);

  const { draft, isOwnRemoval, refusal, confirmStep } = useDraftStep({
    rows: list.rows,
    picks: props.picks,
    lineup: props.lineup,
    mySeat,
    turn,
    pickNo: props.pickNo,
    draftingEntryId,
    refusal: props.refusal,
    askBeforeDraft: props.askBeforeDraft,
    onDraft: props.onDraft,
    focusHome: () => headingRef.current?.focus(),
  });

  // A drafted row is gone from the props by the time its name is needed.
  const names = useRef(new Map<string, { name: string; entryId: string }>());
  for (const row of [...list.shown, ...queued]) {
    const seen = { name: nameOf(row), entryId: row.entry.entryId };
    names.current.set(row.key, seen);
  }
  /** Names a row that went from under focus, unless the room already read it. */
  const sayDrafted = (id: string) => {
    const was = names.current.get(id);
    if (!was || list.rows.some((row) => row.key === id)) return;
    if (!props.pickWasRead(was.entryId)) announcer.polite(`${was.name} was just drafted.`);
  };

  useRowFocusKeeper({
    containerRef: listRef,
    ids: list.shown.map((row) => row.key),
    fallbackRef: headingRef,
    isOwnRemoval,
    onRowGone: sayDrafted,
  });
  useRowFocusKeeper({
    containerRef: queueRef,
    ids: queued.map((row) => row.key),
    fallbackRef: headingRef,
    isOwnRemoval,
    onRowGone: sayDrafted,
  });

  useEffect(() => {
    if (focusAt === null) return;
    const row = list.shown[focusAt];
    if (row) {
      const box = listRef.current;
      (
        box?.querySelector<HTMLElement>(`[data-row-id="${row.key}"][data-row-control="name"]`) ??
        box?.querySelector<HTMLElement>(`[data-row-id="${row.key}"]`) ??
        // A watcher's rookie pick row has nothing to focus.
        headingRef.current
      )?.focus();
    }
    setFocusAt(null);
  }, [focusAt, list.shown, headingRef]);

  const move = (next: TrayStop) => {
    if (next === stop) return;
    props.onStopChange(next);
    announcer.polite(SPOKEN[next]);
  };
  const dragEnd = (event: PointerEvent) => {
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null || Math.abs(from - event.clientY) < DRAG_MIN) return;
    const style = document.documentElement.style;
    const taken =
      (parseFloat(style.getPropertyValue("--md-band-h")) || 0) +
      (parseFloat(style.getPropertyValue("--tab-bar-h")) || 0);
    const most = window.innerHeight - taken;
    const wide = window.matchMedia?.("(min-width: 1024px)").matches;
    const half = Math.min(window.innerHeight * 0.4, 400);
    const tall = Math.max(half, Math.min(most - 96, wide ? WIDE_CAP : most));
    move(
      nearestStop((sectionRef.current?.offsetHeight ?? 0) + from - event.clientY, {
        collapsed: headerRef.current?.offsetHeight ?? 0,
        half,
        tall,
      }),
    );
  };

  // Rookie picks go in order, so each later one waits for the one before it.
  const openAfter = new Map<string, string>();
  let previous: string | null = null;
  for (const row of list.rows) {
    if (row.entry.kind !== "rookie_pick") continue;
    if (previous) openAfter.set(row.key, previous);
    previous = rookiePickNumber(row.entry);
  }

  /** From the line under a taken player. */
  const toggleQueue = (row: PoolViewRow) => {
    const entryId = row.entry.entryId;
    const present = queued.map((one) => one.entry.entryId);
    const has = present.includes(entryId);
    props.onQueueChange?.(has ? removeFromQueue(present, entryId) : addToQueue(present, entryId));
    announcer.polite(
      has ? `${nameOf(row)} removed from your queue.` : `${nameOf(row)} added to your queue, number ${present.length + 1}.`,
    );
  };
  const markOf = (row: PoolViewRow) => read.marks.get(row.entry.entryId);
  const onStrip = useMemo(() => read.supply.map((one) => one.position), [read.supply]);
  const word = turn.kind === "acting" ? "Choose" : "Draft";

  // The same functions each time, so a row is drawn again only when something on it changed.
  const pressDraft = useLatestCallback((row: PoolViewRow) => draft(row));
  const pressBlocked = useLatestCallback(() => announcer.polite(turnText(turn)));
  const pressNotYet = useLatestCallback((blockedBy: string) =>
    announcer.polite(`Opens after ${blockedBy} is taken.`),
  );

  const draftButton = (row: PoolViewRow, rowId: string) => (
    <DraftButton
      name={nameOf(row)}
      word={word}
      allowed={canDraft(turn)}
      busy={draftingEntryId === row.entry.entryId}
      reasonId={reasonId}
      onBlocked={pressBlocked}
      onPress={() => draft(row)}
      rowId={rowId}
      className="shrink-0"
    />
  );

  // Only where the reason line does not already say who is picking.
  const clockLine =
    turn.kind === "paused" || turn.kind === "watching" || turn.kind === "acting"
      ? props.onClockName === null
        ? "No team is on the clock."
        : `${props.onClockName} is on the clock.`
      : null;
  const skipped = skippedBoardLine(list.skippedBoardPlayers, order.boardName);

  return (
    <section
      ref={sectionRef}
      aria-labelledby={titleId}
      className={
        docked
          ? "sticky z-10 flex flex-col overflow-hidden border border-t-4 border-line border-t-accent bg-wash"
          : "sticky z-20 mt-6 flex flex-col overflow-hidden border-t-4 border-accent bg-wash [--md-tray-cap:100dvh] lg:[--md-tray-cap:640px] [@media(max-height:479px)]:static [@media(max-height:479px)]:!h-auto [@media(max-height:479px)]:!max-h-none [@media(max-height:479px)]:!overflow-visible"
      }
      style={
        docked
          ? { top: DOCK_TOP, height: finished ? undefined : DOCK_HEIGHT }
          : {
              bottom: "var(--tab-bar-h, 0px)",
              height: HEIGHT[stop],
              maxHeight: "calc(100dvh - var(--md-band-h, 0px) - var(--tab-bar-h, 0px))",
            }
      }
    >
      <div
        ref={headerRef}
        className="relative flex min-h-14 shrink-0 items-center justify-between gap-2 px-4 py-1"
      >
        {moves && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 flex w-12 -translate-x-1/2 cursor-grab touch-none justify-center pt-1"
            onPointerDown={(event) => {
              dragFrom.current = event.clientY;
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerUp={dragEnd}
            onPointerCancel={() => {
              dragFrom.current = null;
            }}
          >
            <span className="h-1 w-10 bg-line" />
          </div>
        )}
        <h3 id={titleId} ref={headingRef} tabIndex={-1} className="ss-display min-w-0 text-2xl text-ink">
          Draft from here
        </h3>
        {finished && <ReasonLine id={reasonId} text={turnText(turn)} />}
        {moves && (
          <div className="relative flex shrink-0 gap-2">
            <span id={stateId} className="sr-only">
              {SPOKEN[stop]}
            </span>
            {!collapsed && (
              <button
                key="size"
                type="button"
                className={SMALL}
                aria-describedby={stateId}
                onClick={() => move(stop === "tall" ? "half" : "tall")}
              >
                {stop === "tall" ? "Shorter" : "Taller"}
                <span className="sr-only"> draft tray</span>
              </button>
            )}
            <button
              key="open"
              type="button"
              className={SMALL}
              aria-expanded={!collapsed}
              aria-controls={bodyId}
              aria-describedby={stateId}
              onClick={() => move(collapsed ? "half" : "collapsed")}
            >
              {collapsed ? "Open" : "Close"}
              <span className="sr-only"> draft tray</span>
            </button>
          </div>
        )}
      </div>
      {/* Only while the owner picks for a team, and in view with the tray closed. */}
      {props.banner && <div className="shrink-0 px-4 pb-3">{props.banner}</div>}
      {/* The only part that scrolls. No display class here, or it would beat the hidden attribute. */}
      <div
        id={bodyId}
        ref={bodyRef}
        hidden={collapsed}
        className="ss-scroll min-h-0 flex-1 overflow-y-auto border-t border-line-soft [@media(max-height:479px)]:!overflow-visible"
      >
        {!finished && (drawn || !collapsed) && (
          <div className="space-y-2 px-4 pt-3">
            {clockLine && <p className="text-sm text-ink">{clockLine}</p>}
            <ReasonLine id={reasonId} text={turnText(turn)} />
            {refusal && <ReasonLine text={refusal} refusal />}
            <div className="flex flex-wrap items-start gap-2">
              <button type="button" className={SMALL} onClick={props.onBackToBoard}>
                Back to the board
              </button>
              <OrderControl mode="tray" {...order} />
            </div>
          </div>
        )}
        {!finished && (drawn || !collapsed) && (
          <div className={`grid gap-6 p-4 ${docked ? "" : "lg:grid-cols-[1.7fr_1fr]"}`}>
            <div className="min-w-0 space-y-3">
              {list.fallback && (
                <p className="text-sm text-ink-muted">
                  {`That order is not available right now, so the list is in ${order.sourceName} order.`}
                </p>
              )}
              {skipped && <p className="text-sm text-ink-muted">{skipped}</p>}
              <SupplyStrip supply={read.supply} filter={list.filter} onFilter={list.setFilter} narrow />
              <div className="[&>div]:flex [&>div]:flex-wrap [&>div]:items-end [&>div]:gap-3 [&>div>*]:!mt-0">
                <ListFilters
                  search={list.search}
                  onSearch={list.setSearch}
                  filters={list.filters}
                  filter={list.filter}
                  onFilter={list.setFilter}
                  inputRef={searchRef}
                  onStrip={onStrip}
                />
              </div>
              {list.filter === "ROOKIE_PICKS" && (
                <p className="text-sm text-ink-muted">
                  Rookie picks go in order. The first team to take one gets 1.01.
                </p>
              )}
              <div ref={listRef} className="space-y-3">
                {list.total === 0 ? (
                  <>
                    <p className="text-sm text-ink-muted">
                      No players match. Clear the search or choose All.
                    </p>
                    <button
                      type="button"
                      className={SMALL}
                      onClick={() => {
                        list.clear();
                        searchRef.current?.focus();
                      }}
                    >
                      Clear
                    </button>
                  </>
                ) : (
                  <ul role="list" aria-label="Available players" aria-describedby={ppgId}>
                    {list.shown.map((row) => (
                      <TrayRow
                        key={row.key}
                        row={row}
                        mark={markOf(row)}
                        queued={hasTeam && queue.includes(row.entry.entryId)}
                        actions={!watching}
                        blockedBy={row.draftable ? undefined : openAfter.get(row.key)}
                        lineId={`${id}-${row.key}`}
                        docked={docked}
                        word={word}
                        allowed={canDraft(turn)}
                        busy={draftingEntryId === row.entry.entryId}
                        reasonId={reasonId}
                        onDraft={pressDraft}
                        onBlocked={pressBlocked}
                        onNotYet={pressNotYet}
                      />
                    ))}
                  </ul>
                )}
                {list.total > list.shown.length && (
                  <button
                    type="button"
                    className={SMALL}
                    onClick={() => {
                      setFocusAt(list.shown.length);
                      list.showMore();
                    }}
                  >
                    Show 25 more
                  </button>
                )}
              </div>
              <p id={ppgId} className="text-sm text-ink-muted">
                {`PPG is points per game.${read.marks.size > 0 ? ` ${GONE_EXPLAINER}` : ""}`}
              </p>
            </div>
            {hasTeam && (
              <div ref={queueRef} className="min-w-0 space-y-2">
                <h4 className="ss-display border-b border-line pb-2 text-2xl text-ink">
                  Your queue
                </h4>
                {queued.length === 0 ? (
                  <p className="text-sm text-ink-muted">Your queue is empty.</p>
                ) : (
                  <ol role="list">
                    {queued.map((row) => (
                      <li
                        key={row.key}
                        className="flex items-center gap-2 border-b border-line-soft py-2"
                      >
                        <EntryPhoto entry={row.entry} size={28} />
                        <div className="min-w-0 flex-1">
                          <PlayerNameButton entry={row.entry} rowId={row.key} />
                          {markOf(row) && (
                            <div>
                              <GoneMark level={markOf(row)!} />
                            </div>
                          )}
                        </div>
                        {draftButton(row, row.key)}
                      </li>
                    ))}
                  </ol>
                )}
                <TakenTargets
                  taken={read.taken}
                  rows={list.rows}
                  queue={queue}
                  onToggleQueue={toggleQueue}
                  pickWasRead={props.pickWasRead}
                  fallbackRef={headingRef}
                />
              </div>
            )}
          </div>
        )}
      </div>
      {confirmStep}
    </section>
  );
});
