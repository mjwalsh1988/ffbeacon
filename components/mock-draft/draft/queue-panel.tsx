"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  addToQueue,
  moveDownInQueue,
  moveUpInQueue,
  removeFromQueue,
  type PoolViewRow,
} from "@/lib/mock-draft/orderings";
import type { GoneLevel } from "@/lib/mock-draft/gone-before";
import { InjuryFlag } from "../injury-flag";
import {
  DraftButton,
  EntryPhoto,
  EntryTag,
  NflLine,
  PlayerNameButton,
} from "../player-parts";
import { useRoomAnnouncer } from "../room-announcer";
import { useRowFocusKeeper } from "../use-row-focus-keeper";
import { GoneMark } from "../visuals/gone-mark";
import { canDraft, turnText, type DraftTurn } from "./reason-line";
import { TakenTargets } from "./taken-targets";
import type { TakenTarget } from "./use-draft-read";
import { nameOf } from "./use-draft-step";

const NO_MARKS: ReadonlyMap<string, GoneLevel> = new Map();
const NO_TAKEN: readonly TakenTarget[] = [];

/** The member's queue (design spec 6.6 and 0.8). */

const SMALL = "ss-btn ss-btn-outline ss-btn-sm";
const ICON = `${SMALL} w-11 !px-0`;

export function QueuePanel({
  rows,
  queue,
  onQueueChange,
  turn,
  cpuAutopick,
  reasonId,
  draftingEntryId,
  onDraft,
  headingRef,
  isOwnRemoval,
  pickWasRead,
  titled = false,
  marks = NO_MARKS,
  taken = NO_TAKEN,
}: {
  /** Every remaining row, unfiltered (useAvailableList's rows). */
  rows: readonly PoolViewRow[];
  /** Entry ids, first pick first. */
  queue: readonly string[];
  onQueueChange: (queue: string[]) => void;
  turn: DraftTurn;
  /** False when nobody is picked for when time runs out (Wait). */
  cpuAutopick: boolean;
  reasonId: string;
  draftingEntryId: string | null;
  onDraft: (row: PoolViewRow) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  isOwnRemoval?: (rowKey: string) => boolean;
  /** When false for a row drafted from under focus, it is named aloud here. */
  pickWasRead: (entryId: string) => boolean;
  /** The sheet around it has the heading, and headingRef is on that one. */
  titled?: boolean;
  /** Who may be gone before the reader's next pick, by entry id. */
  marks?: ReadonlyMap<string, GoneLevel>;
  /** Queued players other teams just took. */
  taken?: readonly TakenTarget[];
}) {
  const announcer = useRoomAnnouncer();
  const listRef = useRef<HTMLDivElement>(null);
  const items = queue.flatMap((id) => {
    const row = rows.find((r) => r.draftable && r.entry.entryId === id);
    return row ? [row] : [];
  });
  // Entries already drafted drop out of any change sent back.
  const present = items.map((row) => row.entry.entryId);
  // Rows are told apart by key: every rookie pick of a class shares an entry id,
  // so a button would change which pick it acts on.
  const keys = items.map((row) => row.key);
  const [refocus, setRefocus] = useState<{ id: string | null; control: string } | null>(null);
  const names = useRef(new Map<string, { name: string; entryId: string }>());
  for (const row of items) {
    names.current.set(row.key, { name: nameOf(row), entryId: row.entry.entryId });
  }

  const keeper = useRowFocusKeeper({
    containerRef: listRef,
    ids: keys,
    fallbackRef: headingRef,
    isOwnRemoval,
    onRowGone: (key) => {
      const was = names.current.get(key);
      if (!was || rows.some((r) => r.key === key) || pickWasRead(was.entryId)) return;
      announcer.polite(`${was.name} was just drafted.`);
    },
  });

  // Reordering moves the row in the page, which can drop focus. Put it back.
  useEffect(() => {
    if (!refocus) return;
    const target = refocus.id
      ? listRef.current?.querySelector<HTMLElement>(
          `[data-row-id="${refocus.id}"][data-row-control="${refocus.control}"]`,
        )
      : null;
    (target ?? headingRef.current)?.focus();
    setRefocus(null);
  }, [refocus, headingRef]);

  const move = (row: PoolViewRow, control: "up" | "down") => {
    const id = row.entry.entryId;
    const name = nameOf(row);
    const at = present.indexOf(id);
    const to = control === "up" ? at - 1 : at + 1;
    if (to < 0 || to >= present.length) {
      announcer.polite(`${name} is already ${to < 0 ? "first" : "last"} in your queue.`);
      return;
    }
    onQueueChange(control === "up" ? moveUpInQueue(present, id) : moveDownInQueue(present, id));
    setRefocus({ id: row.key, control });
    announcer.polite(`${name} is now number ${to + 1} in your queue.`);
  };

  const remove = (row: PoolViewRow) => {
    const at = keys.indexOf(row.key);
    const left = keys.filter((key) => key !== row.key);
    keeper.ignore(row.key);
    onQueueChange(removeFromQueue(present, row.entry.entryId));
    setRefocus({ id: left[Math.min(at, left.length - 1)] ?? null, control: "remove" });
    announcer.polite(`${nameOf(row)} removed from your queue.`);
  };

  /** From the line under a taken player. */
  const toggleNext = (row: PoolViewRow) => {
    const id = row.entry.entryId;
    const queued = present.includes(id);
    onQueueChange(queued ? removeFromQueue(present, id) : addToQueue(present, id));
    announcer.polite(
      queued ? `${nameOf(row)} removed from your queue.` : `${nameOf(row)} added to your queue, number ${present.length + 1}.`,
    );
  };

  return (
    <section className="space-y-3">
      {!titled && (
        <h3 ref={headingRef} tabIndex={-1} className="ss-display border-b border-line pb-2 text-2xl text-ink">
          Your queue
        </h3>
      )}
      <p className="text-sm text-ink-muted">
        {cpuAutopick
          ? "If your time runs out, your top queued player is drafted for you."
          : "Your queue is your own shortlist. Nobody is picked for in this room."}
      </p>
      <div ref={listRef}>
        {items.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Your queue is empty. Use the Queue button on a player to line him up.
          </p>
        ) : (
          <ol role="list">
            {items.map((row, index) => {
              const id = row.key;
              const name = nameOf(row);
              const mark = marks.get(row.entry.entryId);
              return (
                <li
                  key={id}
                  className={`border-b border-line-soft py-1.5 border-l-4 pl-2 ${mark === "likely" ? "border-l-lamp" : "border-l-transparent"}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="ss-fig w-6 text-sm font-bold text-ink">{index + 1}</span>
                    <EntryPhoto entry={row.entry} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <PlayerNameButton entry={row.entry} rowId={id} />
                        <EntryTag entry={row.entry} />
                        {row.entry.kind === "player" && (
                          <InjuryFlag name={name} injury={row.entry.injury} rowId={id} />
                        )}
                      </div>
                      {mark && <GoneMark level={mark} />}
                    </div>
                    {/* Kept when a turn ends, so focus on it stays put. */}
                    {turn.kind !== "watching" && (
                      <DraftButton
                        name={name}
                        word={turn.kind === "acting" ? "Choose" : "Draft"}
                        allowed={canDraft(turn)}
                        busy={draftingEntryId === row.entry.entryId}
                        reasonId={reasonId}
                        onBlocked={() => announcer.polite(turnText(turn))}
                        onPress={() => onDraft(row)}
                        rowId={id}
                        className="shrink-0"
                      />
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 pl-8">
                    {row.entry.kind === "player" && (
                      <span className="mr-auto text-sm">
                        <NflLine code={row.entry.nflTeam} position={row.entry.position} />
                      </span>
                    )}
                    <button
                      type="button"
                      className={ICON}
                      aria-disabled={index === 0 ? true : undefined}
                      data-row-id={id}
                      data-row-control="up"
                      onClick={() => move(row, "up")}
                    >
                      <ArrowUp aria-hidden="true" className="h-4 w-4" />
                      <span className="sr-only">{`Move up ${name}`}</span>
                    </button>
                    <button
                      type="button"
                      className={ICON}
                      aria-disabled={index === items.length - 1 ? true : undefined}
                      data-row-id={id}
                      data-row-control="down"
                      onClick={() => move(row, "down")}
                    >
                      <ArrowDown aria-hidden="true" className="h-4 w-4" />
                      <span className="sr-only">{`Move down ${name}`}</span>
                    </button>
                    <button
                      type="button"
                      className={SMALL}
                      data-row-id={id}
                      data-row-control="remove"
                      onClick={() => remove(row)}
                    >
                      Remove<span className="sr-only">{` ${name}`}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <TakenTargets
        taken={taken}
        rows={rows}
        queue={present}
        onToggleQueue={toggleNext}
        fallbackRef={headingRef}
        pickWasRead={pickWasRead}
      />
    </section>
  );
}
