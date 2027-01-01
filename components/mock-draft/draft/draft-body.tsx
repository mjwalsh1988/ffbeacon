"use client";

import { useId, useMemo, useRef } from "react";
import {
  addToQueue,
  removeFromQueue,
  type PoolViewRow,
} from "@/lib/mock-draft/orderings";
import { buildTeamRoster } from "@/lib/mock-draft/roster";
import { dropsInList, nextBestGap, topValue, valueGroups, valueSteps } from "@/lib/mock-draft/value-steps";
import { useRoomAnnouncer } from "../room-announcer";
import { useHeldHeight } from "../use-held-height";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { AvailableTable } from "./available-table";
import { ListFilters } from "./list-filters";
import type { DraftViewProps } from "./draft-view";
import { OrderControl, orderName, otherFormatName } from "./order-control";
import { QueuePanel } from "./queue-panel";
import { ReasonLine, turnText } from "./reason-line";
import { RiskLine } from "./risk-line";
import { RUN_STRIP_SPACE, RunStrip } from "./run-strip";
import { SpotlightCard } from "./spotlight-card";
import { SupplyStrip } from "./supply-strip";
import { skippedBoardLine, type AvailableList } from "./use-available-list";
import { NO_READ } from "./use-draft-read";
import { nameOf, useDraftStep } from "./use-draft-step";

/**
 * What the Draft view draws: best available, search, the list and the reader's rail (design
 * spec 6). The banner, roster, chat and phone buttons are slots.
 *
 * NOTHING OVER THE LIST CHANGES HEIGHT while picks are made or as a turn starts, or a press
 * meant for one player would land on another's Draft button. So each part over it keeps
 * space for the most it usually says, and none shares a line with another that could push it.
 */

const NO_DROPS: ReadonlyMap<number, number> = new Map();
/** The positions a value drop is worked out for. */
const WITH_DROPS = new Set<string>(["QB", "RB", "WR", "TE"]);

const WIDE_GRID = "min-[1800px]:room-max:grid-cols-[minmax(0,1fr)_720px]";
/** The queue is as tall as both parts beside it, so the page order is the order on screen. */
const WIDE_RAIL =
  "min-[1800px]:room-max:grid min-[1800px]:room-max:grid-cols-2 min-[1800px]:room-max:grid-rows-[auto_1fr] min-[1800px]:room-max:items-start min-[1800px]:room-max:gap-8 min-[1800px]:room-max:space-y-0 min-[1800px]:room-max:[&>:first-child]:row-span-2";

const NOBODY_GONE = "No one is likely gone before your next pick, so everyone is shown.";
const NO_MATCH = "No players match. Clear the search or choose All.";
const NO_MATCH_GONE = "No one here is likely gone. Press Only likely gone to see everyone.";

/** The room shell moves focus to this heading. Only one Draft view is mounted. */
export const AVAILABLE_PLAYERS_ID = "md-available-players";

export interface DraftBodyProps extends DraftViewProps {
  list: AvailableList;
  /** "Only likely gone" is pressed. */
  onlyGone: boolean;
  /** Answers the players it will show, or null for everyone. */
  onOnlyGone: (on: boolean) => ReadonlySet<string> | null;
}

export function DraftBody(props: DraftBodyProps) {
  const { turn, queue, mySeat, draftingEntryId, order, list, onlyGone, read = NO_READ } = props;
  const announcer = useRoomAnnouncer();
  const reasonId = useId();
  const availableRef = useRef<HTMLHeadingElement>(null);
  const queueRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const holdSpot = useHeldHeight();
  const finishedRef = useRef<HTMLParagraphElement>(null);
  const watching = turn.kind === "watching";
  const hasTeam = mySeat !== null && !watching;
  const rail = hasTeam || Boolean(props.chat);
  /** A maximized room from 1800 px: the queue, and beside it the roster and the chat. */
  const wideRail = hasTeam && turn.kind !== "finished";
  /** With no list left to draw, a phone has room for the chat here too. */
  const chatOnPhone = turn.kind === "finished" && Boolean(props.chat);
  const first = list.rows.find((row) => row.draftable) ?? null;
  const mine =
    hasTeam && turn.kind !== "acting" ? props.picks.filter((pick) => pick.seat === mySeat) : undefined;
  const open = mine ? buildTeamRoster(props.lineup, mine).open : null;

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
    focusHome: () => (availableRef.current ?? finishedRef.current)?.focus(),
  });

  // The card is remounted for each player, so a button never changes its name
  // under focus. Focus goes to the new name, never to Draft or Queue, so a
  // press meant for the last player cannot act on this one.
  const spotNames = useRef(
    new Map<string, { name: string; entryId: string }>(),
  );
  if (first)
    spotNames.current.set(first.key, {
      name: nameOf(first),
      entryId: first.entry.entryId,
    });
  useRowFocusKeeper({
    containerRef: spotRef,
    ids: first ? [first.key] : [],
    fallbackRef: availableRef,
    isOwnRemoval,
    landOn: "name",
    onRowGone: (key) => {
      const was = spotNames.current.get(key);
      const drafted = was && !list.rows.some((row) => row.key === key);
      const lines = [
        drafted && !props.pickWasRead(was.entryId)
          ? `${was.name} was just drafted.`
          : "",
        first ? `Best available is now ${nameOf(first)}.` : "",
      ].filter(Boolean);
      if (lines.length > 0) announcer.polite(lines.join(" "));
    },
  });

  const blocked = () => announcer.polite(turnText(turn));

  const toggleQueue = (row: PoolViewRow) => {
    const id = row.entry.entryId;
    const live = queue.filter((q) =>
      list.rows.some((r) => r.entry.entryId === q),
    );
    if (live.includes(id)) {
      props.onQueueChange(removeFromQueue(live, id));
      announcer.polite(`${nameOf(row)} removed from your queue.`);
    } else {
      const next = addToQueue(live, id);
      props.onQueueChange(next);
      announcer.polite(
        `${nameOf(row)} added to your queue, number ${next.length}.`,
      );
    }
  };

  const boardInUse =
    (order.choice.id === "my_board" || order.choice.id === "staff_board") &&
    list.fallback === null;
  const shownChoice = list.fallback
    ? ({ id: "values", formatSlug: null } as const)
    : order.choice;
  const skipped = skippedBoardLine(list.skippedBoardPlayers, order.boardName);

  // The drops come from the whole pool, so they are worked out once for the room.
  const { entries, teams, lineup } = props;
  const groups = useMemo(() => valueGroups(entries, valueSteps(entries, teams, lineup)), [entries, teams, lineup]);
  const top = useMemo(() => topValue(list.rows.map((row) => row.entry)), [list.rows]);
  /** Only where the list is every player left at one position, in the order of their price. */
  const inPriceOrder = (shownChoice.id === "values" && shownChoice.formatSlug === null) || shownChoice.id === "adp";
  const showDrops = WITH_DROPS.has(list.filter) && list.search.trim() === "" && inPriceOrder;
  const goneOnly = list.only !== null;
  const onStrip = useMemo(() => read.supply.map((one) => one.position), [read.supply]);
  const toggleOnlyGone = () => {
    const next = props.onOnlyGone(!onlyGone);
    if (!next) {
      const count = list.count({ only: null });
      return announcer.polite(`Showing ${count} ${count === 1 ? "player" : "players"}.`);
    }
    if (next.size === 0) return announcer.polite(NOBODY_GONE);
    const count = list.count({ only: next });
    announcer.polite(`Showing ${count} ${count === 1 ? "player" : "players"} likely gone before your next pick.`);
  };
  const myClock = turn.kind === "mine" && read.turn?.onClock ? read.turn : null;
  const riskRows = myClock
    ? read.atRisk.flatMap((entry) => list.rows.find((row) => row.entry.entryId === entry.entryId) ?? [])
    : [];
  const drops = useMemo(
    () => (showDrops && !goneOnly ? dropsInList(list.matching.map((row) => row.entry.entryId), groups) : NO_DROPS),
    [showDrops, goneOnly, list.matching, groups],
  );
  const gap = useMemo(
    () =>
      first
        ? nextBestGap(
            first.entry,
            list.rows.map((row) => row.entry),
          )
        : null,
    [first, list.rows],
  );

  return (
    <div
      className={`grid gap-8 room-max:mx-auto room-max:max-w-[2000px] ${rail ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""} ${wideRail ? WIDE_GRID : ""}`}
    >
      <div className="min-w-0 space-y-5">
        <h2 ref={props.headingRef} tabIndex={-1} className="sr-only">
          Draft
        </h2>
        {props.banner}
        {turn.kind === "finished" ? (
          <div>
            {/* The clock band over this has the one link to the results. */}
            <p ref={finishedRef} tabIndex={-1} className="text-sm text-ink-muted">
              {turnText(turn)}
            </p>
          </div>
        ) : (
          <>
            {props.phoneButtons}
            {refusal && <ReasonLine text={refusal} refusal />}
            <div ref={spotRef}>
              <div ref={holdSpot} className="grid grid-cols-[minmax(0,1fr)]">
                {first && (
                  <SpotlightCard
                    key={first.key}
                    title={
                      shownChoice.id === "name"
                        ? "First on your list"
                        : "Best available"
                    }
                    row={first}
                    open={open}
                    mine={mine}
                    lineup={props.lineup}
                    statSeason={list.statSeason}
                    market={{ sourceName: order.sourceName, top, gap }}
                    turn={turn}
                    reasonId={reasonId}
                    onBlocked={blocked}
                    draftingEntryId={draftingEntryId}
                    queued={queue.includes(first.entry.entryId)}
                    canQueue={hasTeam}
                    onDraft={draft}
                    onToggleQueue={toggleQueue}
                    note={
                      myClock && read.marks.get(first.entry.entryId) === "likely"
                        ? `If you wait, ${nameOf(first)} is likely gone.`
                        : null
                    }
                  />
                )}
              </div>
            </div>
            <div className="space-y-3 border-b border-line pb-2">
              <div className="flex flex-wrap items-start gap-3">
                {/* A set width to start from, so a longer line never pushes the buttons down. */}
                <div className="min-w-0 basis-full sm:flex-1 sm:basis-64">
                  <h3
                    id={AVAILABLE_PLAYERS_ID}
                    ref={availableRef}
                    tabIndex={-1}
                    className="ss-display text-2xl text-ink"
                  >
                    Available players
                  </h3>
                  <div data-turn-space="" className="flex min-h-[47px] flex-wrap content-start gap-x-2">
                    <ReasonLine id={reasonId} text={turnText(turn)} />
                    {myClock && (
                      <p className="text-sm text-ink">
                        {`You pick again in ${myClock.seats.length + 1} ${myClock.seats.length === 0 ? "pick" : "picks"}.`}
                      </p>
                    )}
                  </div>
                </div>
                {hasTeam && (
                  <button
                    type="button"
                    className="ss-btn ss-btn-outline ss-btn-sm !hidden lg:!inline-flex"
                    onClick={() => queueRef.current?.focus()}
                  >
                    Go to your queue
                  </button>
                )}
                <OrderControl mode="list" {...order} />
            </div>
            {/* A row of its own: beside the buttons, a run starting pushed them to another line. */}
            <div className={RUN_STRIP_SPACE}>
              <RunStrip picks={props.picks} />
            </div>
            </div>
            <SupplyStrip supply={read.supply} filter={list.filter} onFilter={list.setFilter} />
            <RiskLine
              rows={riskRows}
              hasTeam={hasTeam}
              nextPickNo={myClock?.pickNo ?? null}
              turn={turn}
              reasonId={reasonId}
              draftingEntryId={draftingEntryId}
              onDraft={draft}
              isOwnRemoval={isOwnRemoval}
              fallbackRef={availableRef}
            />
            {list.fallback && (
              <p className="text-sm text-ink-muted">
                {`That order is not available right now, so the list is in ${order.sourceName} order.`}
              </p>
            )}
            {skipped && <p className="text-sm text-ink-muted">{skipped}</p>}
            <ListFilters
              search={list.search}
              onSearch={list.setSearch}
              filters={list.filters}
              filter={list.filter}
              onFilter={list.setFilter}
              inputRef={searchRef}
              onStrip={onStrip}
            />
            {hasTeam && (
              <div className={`flex flex-wrap content-start items-center gap-x-3 gap-y-1 ${onlyGone ? "min-h-24 xl:min-h-0" : ""}`}>
                <button type="button" className="ss-seg" aria-pressed={onlyGone} onClick={toggleOnlyGone}>
                  Only likely gone
                </button>
                {onlyGone && !goneOnly && <p className="text-sm text-ink">{NOBODY_GONE}</p>}
              </div>
            )}
            <AvailableTable
              shown={list.shown}
              rows={list.rows}
              total={list.total}
              emptyText={goneOnly ? NO_MATCH_GONE : NO_MATCH}
              onShowMore={list.showMore}
              onClear={() => {
                if (onlyGone) props.onOnlyGone(false);
                list.clear();
                searchRef.current?.focus();
              }}
              orderName={orderName(
                shownChoice,
                order.sourceName,
                order.boardName,
                otherFormatName(shownChoice, order.formats, order.roomFormat),
              )}
              sourceName={order.sourceName}
              statSeason={list.statSeason}
              topValue={top}
              drops={drops}
              marks={read.marks}
              boardInUse={boardInUse}
              showRookieHelp={list.filter === "ROOKIE_PICKS"}
              turn={turn}
              reasonId={reasonId}
              onBlocked={blocked}
              draftingEntryId={draftingEntryId}
              queue={queue}
              canQueue={hasTeam}
              onDraft={draft}
              onToggleQueue={toggleQueue}
              fallbackRef={availableRef}
              isOwnRemoval={isOwnRemoval}
              pickWasRead={props.pickWasRead}
            />
          </>
        )}
      </div>
      {rail && (
        <aside
          // A phone hides the roster here, so the finished column is named for what both sizes show.
          aria-label={!hasTeam || chatOnPhone ? "Chat" : "Your team"}
          className={`${chatOnPhone ? "space-y-8" : "hidden space-y-8 lg:block"} ${wideRail ? WIDE_RAIL : ""}`}
        >
          {hasTeam && turn.kind !== "finished" && (
            <QueuePanel
              rows={list.rows}
              queue={queue}
              onQueueChange={props.onQueueChange}
              turn={turn}
              cpuAutopick={props.cpuAutopick}
              reasonId={reasonId}
              draftingEntryId={draftingEntryId}
              onDraft={draft}
              headingRef={queueRef}
              isOwnRemoval={isOwnRemoval}
              pickWasRead={props.pickWasRead}
              marks={read.marks}
              taken={read.taken}
            />
          )}
          {/* On a phone the Teams view has the roster. */}
          {hasTeam && props.roster && <div className={chatOnPhone ? "hidden lg:block" : undefined}>{props.roster}</div>}
          {props.chat}
        </aside>
      )}
      {confirmStep}
    </div>
  );
}
