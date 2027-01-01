"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { STAT_EXPLAINER, rookiePickNumber } from "@/lib/mock-draft/stat-words";
import { GONE_EXPLAINER, type GoneLevel } from "@/lib/mock-draft/gone-before";
import { useRoomAnnouncer } from "../room-announcer";
import { useLatestCallback } from "../use-latest-callback";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { AvailableRow } from "./available-row";
import { canDraft, type DraftTurn } from "./reason-line";
import { nameOf } from "./use-draft-step";

/** The available list as one native table (design spec 6.4). */

interface AvailableTableProps {
  /** The rows to draw. */
  shown: readonly PoolViewRow[];
  /** Every remaining row, unfiltered. */
  rows: readonly PoolViewRow[];
  /** How many match the filter and search. */
  total: number;
  /** What to say when nothing matches. */
  emptyText: string;
  onShowMore: () => void;
  onClear: () => void;
  /** "FF Beacon rankings", for the caption. */
  orderName: string;
  /** The default source's display name. */
  sourceName: string;
  statSeason: number | null;
  /** The highest value among the players left, for the value bars. */
  topValue: number;
  /** Players listed above each big drop in value, by the index of the last of them. */
  drops: ReadonlyMap<number, number>;
  /** Who may be gone before the reader's next pick, by entry id. */
  marks: ReadonlyMap<string, GoneLevel>;
  /** An imported board orders the list, so tier lines are drawn. */
  boardInUse: boolean;
  showRookieHelp: boolean;
  turn: DraftTurn;
  reasonId: string;
  onBlocked: () => void;
  draftingEntryId: string | null;
  queue: readonly string[];
  canQueue: boolean;
  onDraft: (row: PoolViewRow) => void;
  onToggleQueue: (row: PoolViewRow) => void;
  /** Takes focus when the list has no row left to give it to. */
  fallbackRef: RefObject<HTMLElement | null>;
  isOwnRemoval?: (rowKey: string) => boolean;
  /** When false for a row drafted from under focus, it is named aloud here. */
  pickWasRead: (entryId: string) => boolean;
}

interface Group {
  key: string;
  heading: string | null;
  rows: PoolViewRow[];
}

function groupByTier(
  rows: readonly PoolViewRow[],
  boardInUse: boolean,
  sourceName: string,
): Group[] {
  if (!boardInUse) return [{ key: "all", heading: null, rows: [...rows] }];
  const groups: Group[] = [];
  for (const row of rows) {
    const key = row.boardTier === null ? "rest" : String(row.boardTier);
    let group = groups[groups.length - 1];
    if (group?.key !== key) {
      const heading =
        row.boardTier === null
          ? `Not on your board. ${sourceName} order from here.`
          : `Tier ${row.boardTier}`;
      group = { key, heading, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

export function AvailableTable(props: AvailableTableProps) {
  const {
    shown,
    rows,
    total,
    turn,
    canQueue,
    statSeason,
    fallbackRef,
    isOwnRemoval,
    pickWasRead,
  } = props;
  const announcer = useRoomAnnouncer();
  const explainerId = useId();
  const notYetId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const actions = turn.kind !== "watching";
  const columns = (actions ? 7 : 6) + (canQueue ? 1 : 0);
  const indexOf = new Map(shown.map((row, index) => [row.key, index]));

  useRowFocusKeeper({
    containerRef,
    ids: shown.map((row) => row.key),
    fallbackRef,
    isOwnRemoval,
    onRowGone: (key) => {
      const was = namesSeen.current.get(key);
      if (
        !was ||
        rows.some((row) => row.key === key) ||
        pickWasRead(was.entryId)
      )
        return;
      announcer.polite(`${was.name} was just drafted.`);
    },
  });

  // A drafted row is gone from the props by the time its name is needed.
  const namesSeen = useRef(
    new Map<string, { name: string; entryId: string }>(),
  );
  for (const row of shown) {
    namesSeen.current.set(row.key, {
      name: nameOf(row),
      entryId: row.entry.entryId,
    });
  }

  useEffect(() => {
    if (focusAt === null) return;
    const row = shown[focusAt];
    if (row) {
      const box = containerRef.current;
      (
        box?.querySelector<HTMLElement>(
          `[data-row-id="${row.key}"][data-row-control="name"]`,
        ) ??
        box?.querySelector<HTMLElement>(`[data-row-id="${row.key}"]`) ??
        // A watcher's rookie pick row has nothing to focus.
        fallbackRef.current
      )?.focus();
    }
    setFocusAt(null);
  }, [focusAt, shown, fallbackRef]);

  // Rookie picks go in order, so each later one waits for the one before it.
  const openAfter = new Map<string, string>();
  let previous: string | null = null;
  for (const row of rows) {
    if (row.entry.kind !== "rookie_pick") continue;
    if (previous) openAfter.set(row.key, previous);
    previous = rookiePickNumber(row.entry);
  }

  // The same function on each render, so a row that did not change is not drawn again.
  const onDraft = useLatestCallback(props.onDraft);
  const onToggleQueue = useLatestCallback(props.onToggleQueue);
  const onBlocked = useLatestCallback(props.onBlocked);
  const onNotYet = useLatestCallback((first: string) => announcer.polite(`Opens after ${first} is taken.`));
  const allowed = canDraft(turn);
  const queue = new Set(props.queue);

  if (total === 0) {
    return (
      <div ref={containerRef} className="space-y-3">
        <p className="text-sm text-ink-muted">{props.emptyText}</p>
        <button
          type="button"
          className="ss-btn ss-btn-outline ss-btn-sm"
          onClick={props.onClear}
        >
          Clear
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="space-y-3">
      {props.showRookieHelp && (
        <p className="text-sm text-ink-muted">
          Rookie picks go in order. The first team to take one gets 1.01.
        </p>
      )}
      <table className="ss-table" aria-describedby={explainerId}>
        <caption className="sr-only">{`Available players, ${props.orderName} order.`}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-11 !pr-2 xl:w-14">
              Order
            </th>
            <th scope="col">Player</th>
            <th scope="col" className="hidden w-[116px] xl:table-cell">
              Value
            </th>
            {canQueue && (
              <th scope="col" className="hidden w-[150px] whitespace-nowrap xl:table-cell">
                Next pick
              </th>
            )}
            <th scope="col" className="hidden xl:table-cell">
              {statSeason === null ? "Finish" : `${statSeason} finish`}
            </th>
            <th scope="col" className="hidden !pr-4 xl:table-cell">
              PPG
            </th>
            <th scope="col" className="hidden xl:table-cell">
              Beat rate
            </th>
            {actions && (
              <th scope="col" className="w-px !pr-0">
                Actions
              </th>
            )}
          </tr>
        </thead>
        {groupByTier(shown, props.boardInUse, props.sourceName).map(
          (group, index) => (
            <tbody key={`${group.key}-${index}`}>
              {group.heading && (
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={columns}
                    className="ss-kicker border-t border-line"
                  >
                    {group.heading}
                  </th>
                </tr>
              )}
              {group.rows.map((row) => {
                const at = indexOf.get(row.key) ?? -1;
                const id = row.entry.entryId;
                return (
                  <AvailableRow
                    key={row.key}
                    row={row}
                    mark={props.marks.get(id)}
                    queued={queue.has(id)}
                    canQueue={canQueue}
                    actions={actions}
                    blockedBy={row.draftable ? undefined : openAfter.get(row.key)}
                    lineId={`${notYetId}-${row.key}`}
                    topValue={props.topValue}
                    aboveDrop={at < shown.length - 1 ? props.drops.get(at) : undefined}
                    columns={columns}
                    word={turn.kind === "acting" ? "Choose" : "Draft"}
                    allowed={allowed}
                    busy={props.draftingEntryId === id}
                    reasonId={props.reasonId}
                    onDraft={onDraft}
                    onBlocked={onBlocked}
                    onToggleQueue={onToggleQueue}
                    onNotYet={onNotYet}
                  />
                );
              })}
            </tbody>
          ),
        )}
      </table>
      {total > shown.length && (
        <button
          type="button"
          className="ss-btn ss-btn-outline ss-btn-sm"
          onClick={() => {
            setFocusAt(shown.length);
            props.onShowMore();
          }}
        >
          Show 25 more
        </button>
      )}
      <p id={explainerId} className="text-sm text-ink-muted">
        {`Value is the ${props.sourceName} value. ${STAT_EXPLAINER}${props.marks.size > 0 ? ` ${GONE_EXPLAINER}` : ""}`}
      </p>
    </div>
  );
}
