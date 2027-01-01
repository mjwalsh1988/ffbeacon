"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { OVER_PAGE } from "@/lib/dialog-layer";
import { shortPickNumber } from "../board/board-helpers";
import {
  choseIt,
  momentFor,
  momentKicker,
  ownPickWords,
  rankWords,
  stealFacts,
  type PickMoment as Moment,
} from "@/lib/mock-draft/pick-moment";
import type { PickJudgment } from "@/lib/mock-draft/pick-value";
import type { PlayerEntry, PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { pickedName } from "@/lib/mock-draft/announce-lines";
import { teamNameOf } from "@/lib/mock-draft/room-store";
import { EntryPhoto, EntryTag } from "../player-parts";

/**
 * The moment after a pick (design spec 3, P1 and P2): a strip under the clock band for
 * the reader's own pick, and a NICE PICK panel when it is a steal by the shared rule.
 *
 * It hangs from the clock band and lies over the page, so nothing moves for it. It starts
 * from picks already in the room and nothing waits for it. It never lies over the page while
 * the reader is on the clock: there a pick of their own gets its stamp, inside the band. It
 * never covers the draft tray's header: see `besideTray` and `atFoot`. It
 * never takes focus and is not a live region: the room's line for a pick has the facts of
 * the reader's own steal, and the word "Steal" for another person's.
 */

const STRIP_MS = 4000;
/** The stamp, at a turn of the snake where the next pick is already running. */
const STAMP_MS = 2500;
const PANEL_MS = 7000;
/**
 * The right end of the band's row of pick squares, which is its third grid row. At 360 px the
 * eight squares end 84 px from the band's edge and this takes 76, so it covers no square. It
 * is shorter than the space between the clock digits and the time bar.
 */
const STAMP_PLACE =
  "pointer-events-none absolute -right-2 col-start-1 col-end-3 row-start-3 row-end-4 z-20 mt-2 self-center !border-2 !px-1 !pb-0.5 !pt-1 !text-[16px] sm:right-0 sm:!px-2 sm:!text-[20px]";
/** After the pointer or focus leaves the panel. */
const LEAVE_MS = 3000;
const BEAMS = [0, 60, 120, 180, 240, 300];

export interface PickMomentProps {
  picks: readonly RoomPick[];
  seats: readonly Seat[];
  teams: number;
  mySeat: number | null;
  isOwner: boolean;
  /** True while the reader is on the clock. */
  myTurn: boolean;
  byId: ReadonlyMap<string, PoolEntry>;
  judged: ReadonlyMap<number, PickJudgment>;
  adp: ReadonlyMap<string, number> | null;
  /** The reader's "Show pick celebrations" switch. */
  enabled: boolean;
  /** The width of a tray beside the board, as CSS. The strip then ends before it. */
  besideTray?: string | null;
  /** A tray reaches up to the band, so the strip lies over its last rows, as a toast does. */
  atFoot?: boolean;
  /** Where focus goes when it was in the panel and came from nowhere that is left. */
  onFocusLost: () => void;
}

const newestSeq = (picks: readonly RoomPick[]) => picks.reduce((most, pick) => Math.max(most, pick.seq), 0);

export function PickMoment(props: PickMomentProps) {
  const { picks, seats, teams, mySeat, isOwner, myTurn, byId, judged, adp, enabled, besideTray = null, atFoot = false, onFocusLost } = props;
  /** `onTurn`: the reader was on the clock again as the pick landed. */
  const [moment, setMoment] = useState<(Moment & { onTurn: boolean }) | null>(null);
  /** What was drawn last, which stays in the page until it has been closed. */
  const drawn = useRef<ReactNode>(null);
  /** Picks made before the room opened here are not news. */
  const seen = useRef<number | null>(null);
  seen.current ??= newestSeq(picks);
  const panelRef = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<Element | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const close = () => {
    clearTimeout(timer.current);
    const at = document.activeElement;
    const inside = at !== null && at !== document.body && (panelRef.current?.contains(at) ?? false);
    setMoment(null);
    if (!inside) return;
    const back = cameFrom.current as HTMLElement | null;
    cameFrom.current = null;
    if (back && document.contains(back)) back.focus();
    else onFocusLost();
  };
  const closeNow = useRef(close);
  closeNow.current = close;
  const closeIn = (ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => closeNow.current(), ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const afterSeq = seen.current ?? 0;
    const newest = newestSeq(picks);
    if (newest <= afterSeq) return;
    seen.current = newest;
    if (!enabled) return;
    const next = momentFor({ picks, afterSeq, mySeat, isOwner, myTurn, seats, judged });
    // Another team's steal never takes the place of the reader's own pick.
    if (!next || (!next.mine && moment?.mine)) return;
    setMoment({ ...next, onTurn: myTurn });
    closeIn(next.panel ? PANEL_MS : myTurn ? STAMP_MS : STRIP_MS);
  }, [picks, seats, mySeat, isOwner, myTurn, judged, enabled, moment]);

  // The pick was undone, the switch went off, or the reader is on the clock again.
  const gone = moment !== null && (!enabled || !picks.some((pick) => pick.seq === moment.seq));
  const overTurn = moment !== null && myTurn && !moment.onTurn;
  // Before paint, and with the panel still in the page, or the focus in it could not be found.
  useLayoutEffect(() => {
    if (gone || overTurn) closeNow.current();
  }, [gone, overTurn]);

  const panelOpen = moment?.panel === true;
  /** The strip or the panel. The stamp is inside the band and covers nothing. */
  const overPage = moment !== null && !moment.onTurn;
  useEffect(() => {
    if (!overPage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // An open dialog takes Escape first.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.body.querySelector('[aria-modal="true"]')) return;
      // Used up here, so the phone tray under it stays open.
      event.preventDefault();
      closeNow.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [overPage]);

  if (!moment) return null;
  if (gone || overTurn) return drawn.current;
  const { pick, mine, title, seq } = moment;
  const found = judged.get(pick.pickNo);
  const entry = byId.get(pick.entryId) ?? null;
  const name = pickedName(pick, picks, teams);
  const at = shortPickNumber(pick.pickNo, teams);
  // From lg the view links are under the band, and the queue is in the right column: it starts
  // below the links (24 px of space, then their height) and keeps to the left.
  const place = atFoot
    ? "fixed inset-x-0 bottom-[var(--tab-bar-h,0px)] z-20 w-full sm:right-auto sm:w-[560px]"
    : "absolute right-0 top-full z-20 w-full sm:w-[560px] lg:left-0 lg:right-auto lg:top-[calc(100%+var(--md-links-h,0px)+32px)]";
  const style = besideTray && !atFoot ? { maxWidth: `calc(100% - ${besideTray} - 24px)` } : undefined;
  const stamp = "md-stamp-in ss-stamp ss-stamp-r ss-stamp-sm shrink-0 border-lamp bg-lamp text-on-lamp";

  if (moment.onTurn) {
    drawn.current = (
      <span
        key={seq}
        aria-hidden="true"
        data-pick-moment="stamp"
        className={`${stamp} ${STAMP_PLACE}`}
      >
        Drafted
      </span>
    );
    return drawn.current;
  }

  if (!panelOpen || !title || !found) {
    drawn.current = (
      <div
        key={seq}
        aria-hidden="true"
        data-pick-moment="strip"
        {...OVER_PAGE}
        style={style}
        // It takes the press, which would land on a button nobody can see under it.
        onClick={() => closeNow.current()}
        className={`md-pick-in flex items-center gap-3 border-b-4 border-lamp bg-ground px-4 py-3 ${place}`}
      >
        <EntryPhoto entry={entry ?? pick} size={56} />
        <span className="min-w-0 flex-1">
          <span className="ss-kicker block">
            {momentKicker(moment, teamNameOf(seats, pick.seat), isOwner)}
          </span>
          <span className="ss-display line-clamp-2 break-words text-2xl text-ink sm:text-3xl">{name}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <EntryTag entry={pick} />
            {mine ? ownPickWords(pick, picks, at) : found && rankWords(found)}
            {title && choseIt(pick, mySeat, isOwner) && <span className="ss-tag ss-tag-lamp">Steal</span>}
          </span>
        </span>
        <span className={stamp}>{mine ? "Drafted" : "Steal"}</span>
      </div>
    );
    return drawn.current;
  }

  const facts = stealFacts(
    pick,
    found,
    picks,
    entry?.kind === "player" ? (entry as PlayerEntry) : null,
    pick.kind === "player" ? (adp?.get(pick.playerId) ?? null) : null,
  );
  drawn.current = (
    <div
      key={seq}
      ref={panelRef}
      role="group"
      aria-label={title}
      data-pick-moment="panel"
      {...OVER_PAGE}
      style={style}
      className={`md-pick-in overflow-hidden border-b-4 border-violet bg-lamp p-4 text-on-lamp sm:p-5 ${place}`}
      onPointerEnter={() => clearTimeout(timer.current)}
      onPointerLeave={() => closeIn(LEAVE_MS)}
      onFocus={(event: FocusEvent) => {
        clearTimeout(timer.current);
        const from = event.relatedTarget as Element | null;
        if (from && !panelRef.current?.contains(from)) cameFrom.current = from;
      }}
      onBlur={(event: FocusEvent) => {
        if (!panelRef.current?.contains(event.relatedTarget as Node | null)) closeIn(LEAVE_MS);
      }}
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="relative mt-1 shrink-0">
          {BEAMS.map((turn) => (
            <span key={turn} className="absolute left-1/2 top-1/2 h-0" style={{ transform: `rotate(${turn}deg)` }}>
              <span className="md-beam ml-14 block h-1.5 w-16 bg-violet" />
            </span>
          ))}
          <span className="relative block border-4 border-on-lamp">
            <EntryPhoto entry={entry ?? pick} size={96} />
          </span>
        </span>
        <div className="relative min-w-0 flex-1">
          <p className="ss-display text-[40px] text-on-lamp sm:text-[64px]">{title}</p>
          <p className="break-words text-lg font-bold text-on-lamp">{name}</p>
          <ul role="list" className="mt-1 space-y-0.5 text-sm font-medium text-on-lamp">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={() => closeNow.current()}
          className="relative -mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center text-on-lamp outline-offset-[-4px] focus-visible:outline focus-visible:outline-3 focus-visible:outline-on-lamp"
        >
          <X aria-hidden="true" className="h-5 w-5" />
          <span className="sr-only">{`Close ${title}`}</span>
        </button>
      </div>
    </div>
  );
  return drawn.current;
}
