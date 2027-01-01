"use client";

import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { isPageCovered, isTopDialog } from "@/lib/dialog-layer";
import { GONE_EXPLAINER } from "@/lib/mock-draft/gone-before";
import { addToQueue, removeFromQueue, type PoolViewRow } from "@/lib/mock-draft/orderings";
import { STAT_EXPLAINER, rookiePickNumber } from "@/lib/mock-draft/stat-words";
import type { TrayLayout, TrayState } from "@/lib/mock-draft/tray-layout";
import { topValue } from "@/lib/mock-draft/value-steps";
import { orderName, otherFormatName, type OrderControlProps } from "../draft/order-control";
import { ReasonLine, canDraft, turnText, type DraftTurn } from "../draft/reason-line";
import { skippedBoardLine, useAvailableList, type AvailableListInput } from "../draft/use-available-list";
import { NO_READ, type DraftRead } from "../draft/use-draft-read";
import { nameOf, useDraftStep } from "../draft/use-draft-step";
import { useRoomAnnouncer } from "../room-announcer";
import { useHeldHeight } from "../use-held-height";
import { useLatestCallback } from "../use-latest-callback";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import type { TrayItemProps } from "./tray-actions";
import { PAD, TrayHeader } from "./tray-header";
import { TrayCompactRow } from "./tray-compact-row";
import { TrayQueue } from "./tray-queue";
import { TrayRow } from "./tray-row";
import { TrayTable } from "./tray-table";
import { TrayTableRow } from "./tray-table-row";
import { FiltersButton, TrayChips, TrayToolbar, TrayTools, filtersOn, type TraySide } from "./tray-toolbar";
import { useTrayHeight } from "./use-tray-height";

/**
 * The tray on the Board view: the member's own list and queue, so they can draft without
 * leaving the board (design spec 4, 1 and 2). It is a labeled region, not a dialog. It
 * stands beside the board, across the bottom of the screen, or on a phone as one short row
 * that opens up to the clock. Only the reader opens or moves it, on their own turn too.
 *
 * WHEN IT MOVES only classes and styles change, on the same section. No portal and no key on
 * it, or the pressed button would be a new element and lose focus.
 *
 * THE PHONE TRAY closes on Escape, as it can lie over the board control that has focus. It is
 * the lowest layer: a dialog, the strip or panel after a pick, a bubble over it and then its
 * own open Filters take the key first.
 *
 * NOTHING OVER THE LIST CHANGES HEIGHT as a turn starts or a pick is refused. The turn lines
 * keep room for two lines, and for more once a long team name has needed them. A refusal that
 * is longer lies over what is under it.
 */

export type TrayStop = "collapsed" | "half" | "tall";

const STOPS: readonly TrayStop[] = ["collapsed", "half", "tall"];
const SPOKEN: Record<TrayStop, string> = {
  collapsed: "Tray closed.",
  half: "Tray half open.",
  tall: "Tray fully open.",
};
const PHONE_OPEN = "Tray open.";

const BAND = "var(--md-band-h, 0px)";
const BAR = "var(--tab-bar-h, 0px)";
/** Leaves the team names and one round of the board in view over it. */
const BOARD_MIN = 220;
/** The most of the screen that half takes. A tablet has the height, and its rows are taller. */
const HALF_MOST = { tablet: { part: 0.5, most: 480 }, desktop: { part: 0.46, most: 400 } };
function heightOf(stop: TrayStop, { part, most }: { part: number; most: number }): string | undefined {
  if (stop === "collapsed") return undefined;
  const half = `max(260px, min(${part * 100}dvh, ${most}px, calc(100dvh - ${BAND} - var(--md-links-h, 0px) - ${BAR} - ${BOARD_MIN}px)))`;
  return stop === "half"
    ? half
    : `max(${half}, min(var(--md-tray-cap, 100dvh), calc(100dvh - ${BAND} - ${BAR} - 96px)))`;
}
/** All the space between the clock and the bar at the foot of the screen. */
const PHONE_HEIGHT = `max(320px, calc(100dvh - ${BAND} - ${BAR}))`;
/** Beside the board: under the clock band and the view links. */
const SIDE_STYLE = { top: `calc(${BAND} + 64px)`, height: `calc(100dvh - ${BAND} - 80px)` };
/** The tallest a fully open tray gets from lg up. */
const WIDE_CAP = 640;

const SIDE_LOOK = "z-10 border border-t-4 border-line border-t-accent";
/** Under the clock band, so what hangs from the band can be seen and closed over an open tray. */
const BOTTOM_LOOK =
  "z-[18] mt-6 ml-[calc(-1*var(--md-bleed-l,0px))] mr-[calc(-1*var(--md-bleed-r,0px))] border-t-4 border-accent [--md-tray-cap:100dvh] lg:[--md-tray-cap:640px] [@media(max-height:479px)]:static [@media(max-height:479px)]:!h-auto [@media(max-height:479px)]:!max-h-none [@media(max-height:479px)]:!overflow-visible";
const SMALL = "ss-btn ss-btn-outline ss-btn-sm";

const SLIDE = { duration: 220, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
const stillness = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The stop whose height is closest to the height a drag asked for. */
export function nearestStop(height: number, heights: Record<TrayStop, number>): TrayStop {
  return STOPS.reduce((best, stop) =>
    Math.abs(heights[stop] - height) < Math.abs(heights[best] - height) ? stop : best,
  );
}

const pixels = (name: string) =>
  parseFloat(document.documentElement.style.getPropertyValue?.(name) ?? "") || 0;

export interface DraftTrayProps extends Omit<AvailableListInput, "choice"> {
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  turn: DraftTurn;
  /** The team on the clock. Null when no team is. */
  onClockName: string | null;
  /** That team is the reader's own. */
  onClockIsMe?: boolean;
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
  /** Where it stands and how it looks, from trayState(). */
  state: TrayState;
  onLayoutChange: (change: Partial<TrayLayout>) => void;
  /** Why the last choice of place or width is not saved. The hook that saves it also says it. */
  saveProblem?: string | null;
  /** The saved height of the tray at the bottom. Null when the member never chose one. */
  stop: TrayStop | null;
  onStopChange: (stop: TrayStop) => void;
  /** The phone tray, whose state is not saved. */
  phoneOpen: boolean;
  onPhoneOpenChange: (open: boolean) => void;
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

/** Memoized, so an event that changes none of its props does not draw it. */
export const DraftTray = memo(function DraftTray(props: DraftTrayProps) {
  const { turn, queue, mySeat, draftingEntryId, order, state, read = NO_READ } = props;
  const announcer = useRoomAnnouncer();
  const list = useAvailableList({ ...props, choice: order.choice });
  const id = useId();
  const reasonId = `${id}-reason`;
  const bodyId = `${id}-body`;
  const explainerId = `${id}-explainer`;
  const sectionRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const headingRef = props.headingRef ?? ownHeading;
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const [chosenSide, setSide] = useState<TraySide>("players");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = `${id}-filters`;
  const holdTurn = useHeldHeight();

  const { place } = state;
  const watching = turn.kind === "watching";
  const hasTeam = mySeat !== null && !watching;
  // A finished draft leaves nothing to open.
  const finished = turn.kind === "finished";
  const stop: TrayStop = finished ? "collapsed" : (props.stop ?? "collapsed");
  const open = !finished && (place === "side" || (place === "phone" ? props.phoneOpen : stop !== "collapsed"));
  const side: TraySide = hasTeam && !state.queueBeside ? chosenSide : "players";
  const phone = place === "phone";
  const halfMost = state.canMove ? HALF_MOST.desktop : HALF_MOST.tablet;
  /** The chips, the order and the supply are under one button. The bottom tray has the width for them. */
  const folded = place !== "bottom";
  const pad = PAD[place];
  const queued = queue.flatMap((entryId) => {
    const row = list.rows.find((r) => r.draftable && r.entry.entryId === entryId);
    return row ? [row] : [];
  });

  useTrayHeight({
    sectionRef,
    toolbarRef,
    chipsRef,
    place,
    open,
    parts: `${side} ${state.queueBeside} ${open}`,
  });

  // A closed tray has nothing in its body, so focus inside it moves up to the heading first.
  const [drawn, setDrawn] = useState(open);
  useLayoutEffect(() => {
    if (!open && bodyRef.current?.contains(document.activeElement)) headingRef.current?.focus();
    setDrawn(open);
  }, [open, headingRef]);

  // The search box stays in view as the list scrolls, so the first matches must be too.
  useLayoutEffect(() => {
    if (list.search && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [list.search]);

  /** What these open is at the top of the list, and the line they are on stays in view. */
  const showWhatOpens = (event: MouseEvent) => {
    const opener = (event.target as HTMLElement).closest?.('button[aria-expanded="false"]');
    // A row inside an open panel opens its own part right under itself.
    if (!opener || opener.closest("[data-tray-panel]") || !toolbarRef.current?.contains(opener)) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  // ---- Moving, opening and closing ------------------------------------------

  /** The button that moved the tray, to keep in view. */
  const pressed = useRef<HTMLElement | null>(null);
  /** Where the tray's top was before a change of height. */
  const topBefore = useRef<number | null>(null);
  const phoneWasOpen = useRef(props.phoneOpen);
  const noteTop = () => {
    topBefore.current = sectionRef.current?.getBoundingClientRect?.().top ?? null;
  };

  useLayoutEffect(() => {
    pressed.current?.scrollIntoView?.({ block: "nearest" });
    pressed.current = null;
  }, [state]);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const before = topBefore.current;
    topBefore.current = null;
    // Also when "Go to the draft tray" opened it.
    const rise = phone && props.phoneOpen && !phoneWasOpen.current;
    phoneWasOpen.current = props.phoneOpen;
    const now = section?.getBoundingClientRect?.();
    if (!section || !now) return;
    const still = stillness();
    const moved = before === null ? 0 : before - now.top;
    if (!still && moved !== 0) {
      section.animate?.([{ transform: `translateY(${moved}px)` }, { transform: "none" }], SLIDE);
    }
    if (!rise) return;
    // With the page at its top the band is still low, and the foot of the tray is under the bar.
    const gap = now.bottom - (window.innerHeight - pixels("--tab-bar-h"));
    if (gap > 0) window.scrollBy?.({ top: gap, behavior: still ? "auto" : "smooth" });
  }, [open, stop, phone, props.phoneOpen]);

  const setStop = (next: TrayStop) => {
    if (next === stop) return;
    noteTop();
    props.onStopChange(next);
    announcer.polite(SPOKEN[next]);
  };
  const setPhoneOpen = (next: boolean) => {
    if (next === props.phoneOpen) return;
    noteTop();
    props.onPhoneOpenChange(next);
    announcer.polite(next ? PHONE_OPEN : SPOKEN.collapsed);
  };
  const toggleOpen = () => {
    if (place === "phone") setPhoneOpen(!open);
    else setStop(open ? "collapsed" : "half");
  };
  const closeOnEscape = useLatestCallback((event: KeyboardEvent) => {
    const section = sectionRef.current;
    if (event.key !== "Escape" || event.defaultPrevented || !section) return;
    if (!isTopDialog(section) || isPageCovered()) return;
    // A menu of the site's own, outside the Board view, takes its own keys.
    const at = document.activeElement;
    const view = section.parentElement?.closest?.("section") ?? section;
    if (at && at !== document.body && !view.contains(at)) return;
    event.preventDefault();
    // One press, one thing: words in the search box go first.
    if (at === searchRef.current && list.search !== "") return list.setSearch("");
    const filters = section.querySelector<HTMLElement>(`[aria-controls="${filtersId}"]`);
    if (filtersOpen && at && (at === filters || document.getElementById(filtersId)?.contains(at))) {
      setFiltersOpen(false);
      filters?.focus();
      return;
    }
    headerRef.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
    setPhoneOpen(false);
  });
  useEffect(() => {
    if (!phone || !open) return;
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [phone, open, closeOnEscape]);
  const toggleWidth = (button: HTMLElement) => {
    pressed.current = button;
    props.onLayoutChange({ wide: !state.wide });
    announcer.now(
      state.wide ? "Draft tray is back to its normal width." : "Draft tray is wider, with more columns.",
    );
  };
  const togglePlace = (button: HTMLElement) => {
    pressed.current = button;
    const down = place === "side";
    // Closed at the bottom, it would look as if it had gone.
    if (down && stop === "collapsed") props.onStopChange("half");
    props.onLayoutChange({ dock: down ? "bottom" : "side" });
    announcer.now(down ? "Draft tray moved to the bottom of the screen." : "Draft tray moved beside the board.");
  };
  const onDrag = (up: number) => {
    const height = (sectionRef.current?.offsetHeight ?? 0) + up;
    const closed = headerRef.current?.offsetHeight ?? 0;
    const most = window.innerHeight - pixels("--md-band-h") - pixels("--tab-bar-h");
    if (place === "phone") return setPhoneOpen(height > (closed + Math.max(320, most)) / 2);
    const capped = window.matchMedia?.("(min-width: 1024px)").matches;
    const half = Math.max(
      260,
      Math.min(window.innerHeight * halfMost.part, halfMost.most, most - pixels("--md-links-h") - BOARD_MIN),
    );
    const tall = Math.max(half, Math.min(most - 96, capped ? WIDE_CAP : most));
    setStop(nearestStop(height, { collapsed: closed, half, tall }));
  };

  // The screen can change the look with no press, as when a tablet is turned. The rows are then
  // other elements, so focus goes to the same control in the new ones, else to the heading.
  const lastInside = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onFocusIn = (event: Event) => {
      const target = event.target as HTMLElement;
      lastInside.current = sectionRef.current?.contains(target) ? target : null;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);
  useLayoutEffect(() => {
    const last = lastInside.current;
    const section = sectionRef.current;
    const loose = document.activeElement === null || document.activeElement === document.body;
    if (!last || !section || section.contains(last) || !loose) return;
    const row = last.getAttribute("data-row-id");
    const same = row
      ? section.querySelector<HTMLElement>(
          `[data-row-id="${row}"][data-row-control="${last.getAttribute("data-row-control")}"]`,
        )
      : null;
    (same ?? headingRef.current)?.focus();
  }, [state, headingRef]);

  // ---- Drafting and the queue -------------------------------------------------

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
    names.current.set(row.key, { name: nameOf(row), entryId: row.entry.entryId });
  }
  /** Names a row that went from under focus, unless the room already read it. */
  const sayDrafted = (key: string) => {
    const was = names.current.get(key);
    if (!was || list.rows.some((row) => row.key === key)) return;
    if (!props.pickWasRead(was.entryId)) announcer.polite(`${was.name} was just drafted.`);
  };

  useRowFocusKeeper({
    containerRef: listRef,
    ids: list.shown.map((row) => row.key),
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

  // Rookie picks go in order, so each later one waits for the one before it.
  const openAfter = new Map<string, string>();
  let previous: string | null = null;
  for (const row of list.rows) {
    if (row.entry.kind !== "rookie_pick") continue;
    if (previous) openAfter.set(row.key, previous);
    previous = rookiePickNumber(row.entry);
  }

  // The same functions each time, so a row is drawn again only when something on it changed.
  const pressDraft = useLatestCallback((row: PoolViewRow) => draft(row));
  const pressBlocked = useLatestCallback(() => announcer.polite(turnText(turn)));
  const pressNotYet = useLatestCallback((blockedBy: string) => announcer.polite(`Opens after ${blockedBy} is taken.`));
  const toggleQueue = useLatestCallback((row: PoolViewRow) => {
    const entryId = row.entry.entryId;
    const present = queued.map((one) => one.entry.entryId);
    const has = present.includes(entryId);
    props.onQueueChange?.(has ? removeFromQueue(present, entryId) : addToQueue(present, entryId));
    announcer.polite(
      has
        ? `${nameOf(row)} removed from your queue.`
        : `${nameOf(row)} added to your queue, number ${present.length + 1}.`,
    );
  });
  const itemProps = (row: PoolViewRow): TrayItemProps => ({
    row,
    mark: read.marks.get(row.entry.entryId),
    queued: hasTeam && queue.includes(row.entry.entryId),
    canQueue: hasTeam,
    actions: !watching,
    blockedBy: row.draftable ? undefined : openAfter.get(row.key),
    lineId: `${id}-${row.key}`,
    word: turn.kind === "acting" ? "Choose" : "Draft",
    allowed: canDraft(turn),
    busy: draftingEntryId === row.entry.entryId,
    reasonId,
    onDraft: pressDraft,
    onBlocked: pressBlocked,
    onToggleQueue: toggleQueue,
    onNotYet: pressNotYet,
  });

  // ---- Words --------------------------------------------------------------------

  // Only where the reason line does not already say who is picking.
  const clockLine =
    turn.kind === "paused" || turn.kind === "watching" || turn.kind === "acting"
      ? props.onClockName === null
        ? "No team is on the clock."
        : props.onClockIsMe
          ? "You are on the clock."
          : `${props.onClockName} is on the clock.`
      : null;
  const skipped = skippedBoardLine(list.skippedBoardPlayers, order.boardName);
  const shownChoice = list.fallback ? ({ id: "values", formatSlug: null } as const) : order.choice;
  const top = useMemo(() => topValue(list.rows.map((row) => row.entry)), [list.rows]);
  const nextPick = place === "bottom" && hasTeam;

  // A refusal takes the turn lines' place. They stay for a screen reader, as Draft points at them.
  // The clock band is right over the tray and shows the team on the clock, so only the widest
  // tray, which has empty room for it, shows that line too.
  const turnLines = (
    <div
      key={place}
      ref={holdTurn}
      data-turn-space=""
      className={`flex flex-col ${folded ? "min-h-8 [&_p]:!text-xs [&_p]:!leading-4" : "min-h-[47px] justify-center"}`}
    >
      {refusal && (
        <div data-refusal-space="" className={`relative z-[6] flex flex-col ${folded ? "h-8" : "h-[47px] justify-center"}`}>
          <div className={turn.kind === "mine" ? "bg-violet" : "bg-wash"}>
            <ReasonLine text={refusal} refusal />
          </div>
        </div>
      )}
      <div className={refusal ? "sr-only" : undefined}>
        {clockLine && <p className={state.canMove && !folded ? "text-sm text-ink" : "sr-only"}>{clockLine}</p>}
        <ReasonLine id={reasonId} text={turnText(turn)} />
      </div>
    </div>
  );

  const Row = state.narrow ? TrayRow : TrayCompactRow;
  const rows =
    list.total === 0 ? (
      <>
        <p className="text-sm text-ink-muted">No players match. Clear the search or choose All.</p>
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
    ) : state.table ? (
      <TrayTable
        orderName={orderName(
          shownChoice,
          order.sourceName,
          order.boardName,
          otherFormatName(shownChoice, order.formats, order.roomFormat),
        )}
        statSeason={list.statSeason}
        nextPick={nextPick}
        actions={!watching}
        describedBy={explainerId}
      >
        {list.shown.map((row) => (
          <TrayTableRow
            key={row.key}
            {...itemProps(row)}
            topValue={top}
            nextPick={nextPick}
            markBeside={nextPick && state.canMove}
            tightName={state.wide}
          />
        ))}
      </TrayTable>
    ) : (
      <ul role="list" aria-label="Available players" aria-describedby={explainerId}>
        {list.shown.map((row) => (
          <Row key={row.key} {...itemProps(row)} />
        ))}
      </ul>
    );

  const players = (
    <div className="min-w-0 space-y-3">
      <div ref={listRef} className="space-y-3">
        {rows}
        <div className="flex flex-wrap gap-2">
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
          <button type="button" className={SMALL} onClick={props.onBackToBoard}>
            Back to the board
          </button>
        </div>
      </div>
      <p id={explainerId} className="text-sm text-ink-muted">
        {[
          `Value is the ${order.sourceName} value.`,
          STAT_EXPLAINER,
          list.statSeason !== null && `Finish and PPG are from ${list.statSeason}.`,
          read.marks.size > 0 && GONE_EXPLAINER,
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    </div>
  );

  const tools = <TrayTools order={order} supply={read.supply} list={list} narrow={!state.table} />;
  const notes = [
    list.fallback && `That order is not available right now, so the list is in ${order.sourceName} order.`,
    skipped,
    list.filter === "ROOKIE_PICKS" && "Rookie picks go in order. The first team to take one gets 1.01.",
  ].filter(Boolean);

  const queueList = hasTeam && (
    <TrayQueue
      queued={queued}
      rows={list.rows}
      taken={read.taken}
      itemProps={itemProps}
      onQueueChange={(next) => props.onQueueChange?.(next)}
      onToggleTaken={toggleQueue}
      fallbackRef={headingRef}
      isOwnRemoval={isOwnRemoval}
      onRowGone={sayDrafted}
      pickWasRead={props.pickWasRead}
    />
  );

  return (
    <section
      ref={sectionRef}
      aria-labelledby={`${id}-title`}
      className={`sticky flex flex-col overflow-hidden bg-wash ${place === "side" ? SIDE_LOOK : BOTTOM_LOOK}`}
      style={
        place === "side"
          ? { top: SIDE_STYLE.top, height: finished ? undefined : SIDE_STYLE.height }
          : {
              bottom: BAR,
              height: phone ? (open ? PHONE_HEIGHT : undefined) : heightOf(stop, halfMost),
              maxHeight: place === "phone" ? undefined : `calc(100dvh - ${BAND} - ${BAR})`,
            }
      }
    >
      <TrayHeader
        titleId={`${id}-title`}
        bodyId={bodyId}
        headerRef={headerRef}
        headingRef={headingRef}
        state={state}
        open={open}
        tall={stop === "tall"}
        finished={finished}
        stateWords={place === "phone" && open ? PHONE_OPEN : SPOKEN[open ? stop : "collapsed"]}
        myTurn={turn.kind === "mine"}
        turnLines={finished ? <ReasonLine id={reasonId} text={turnText(turn)} /> : open || !folded ? turnLines : undefined}
        onWidth={toggleWidth}
        onSize={() => setStop(stop === "tall" ? "half" : "tall")}
        onOpen={toggleOpen}
        onPlace={togglePlace}
        onDrag={onDrag}
      />
      {/* Only while the owner picks for a team, and in view with the tray closed. */}
      {props.banner && <div className={`shrink-0 pb-3 ${pad}`}>{props.banner}</div>}
      {/* The only part that scrolls. No display class here, or it would beat the hidden attribute. */}
      <div
        id={bodyId}
        ref={bodyRef}
        hidden={!open}
        onClickCapture={showWhatOpens}
        className="ss-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line [@media(max-height:479px)]:!overflow-visible"
        style={{ scrollPaddingTop: `calc(var(--md-tray-stick, 0px) + ${state.table ? 48 : 4}px)` }}
      >
        {!finished && (drawn || open) && (
          <>
            <TrayToolbar
              toolbarRef={toolbarRef}
              searchRef={searchRef}
              list={list}
              side={side}
              onSide={hasTeam && !state.queueBeside ? setSide : null}
              queued={queued.length}
              chipsHere={state.queueBeside}
              short={folded}
              searchWords={state.narrow ? "Search" : undefined}
              pad={pad}
            >
              {folded ? (
                <FiltersButton
                  on={filtersOn(list, order)}
                  open={filtersOpen}
                  panelId={filtersId}
                  onToggle={() => setFiltersOpen(!filtersOpen)}
                />
              ) : (
                tools
              )}
            </TrayToolbar>
            {side === "players" && (
              <>
                {folded ? (
                  <div id={filtersId} hidden={!filtersOpen}>
                    <TrayChips chipsRef={chipsRef} list={list} pad={pad} stick={false} />
                    <div className={`flex flex-wrap gap-2 pb-2 ${pad}`}>{tools}</div>
                  </div>
                ) : (
                  !state.queueBeside && <TrayChips chipsRef={chipsRef} list={list} pad={pad} stick />
                )}
                {notes.length > 0 && (
                  <div className={`space-y-2 pb-2 ${pad}`}>
                    {notes.map((note) => (
                      <p key={String(note)} className="text-sm text-ink-muted">
                        {note}
                      </p>
                    ))}
                  </div>
                )}
              </>
            )}
            {props.saveProblem && (
              <p className={`pb-2 text-sm text-ink ${pad}`}>
                <span className="block border-l-4 border-flare-ink pl-3">{props.saveProblem}</span>
              </p>
            )}
            <div
              className={`pb-4 ${pad} ${state.queueBeside && hasTeam ? "grid grid-cols-[minmax(0,1fr)_380px] items-start gap-6" : ""}`}
            >
              {side === "players" ? players : queueList}
              {state.queueBeside && queueList}
            </div>
          </>
        )}
      </div>
      {confirmStep}
    </section>
  );
});
