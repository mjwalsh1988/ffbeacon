"use client";

import { memo } from "react";
import type { GoneLevel } from "@/lib/mock-draft/gone-before";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { rookieRankWords } from "@/lib/mock-draft/stat-words";
import { sameRowProps } from "../draft/available-row";
import { nameOf } from "../draft/use-draft-step";
import { InjuryFlag } from "../injury-flag";
import { DraftButton, EntryPhoto, EntryTag, NotYetButton, PlayerNameButton, StatCells } from "../player-parts";
import { GoneMark } from "../visuals/gone-mark";

/**
 * One player in the draft tray. Like a row of the Draft view it is drawn again only when
 * something on it changed, so the handlers must be the same function each time.
 */

export interface TrayRowProps {
  row: PoolViewRow;
  /** Whether he may be gone before the reader's next pick. */
  mark: GoneLevel | undefined;
  queued: boolean;
  /** False for a watcher, who has no buttons. */
  actions: boolean;
  /** The rookie pick that has to go before this one. */
  blockedBy: string | undefined;
  /** The id of the line that says so. */
  lineId: string;
  /** True in the column beside the board, which is narrow on any screen. */
  docked: boolean;
  word: "Draft" | "Choose";
  allowed: boolean;
  busy: boolean;
  reasonId: string;
  onDraft: (row: PoolViewRow) => void;
  onBlocked: () => void;
  onNotYet: (blockedBy: string) => void;
}

export const TrayRow = memo(function TrayRow({
  row,
  mark,
  queued,
  actions,
  blockedBy,
  lineId,
  docked,
  word,
  allowed,
  busy,
  reasonId,
  onDraft,
  onBlocked,
  onNotYet,
}: TrayRowProps) {
  const name = nameOf(row);
  const { entry } = row;
  return (
    <li className="flex items-center gap-2 border-b border-line-soft py-2">
      <span className="ss-fig w-8 shrink-0 text-sm font-bold text-ink">
        {row.order ?? <span className="text-xs">None</span>}
      </span>
      <EntryPhoto entry={entry} size={28} />
      <div
        className={`flex min-w-0 flex-1 flex-col ${docked ? "" : "sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3"}`}
      >
        <div className="flex flex-wrap items-center gap-x-2">
          <PlayerNameButton entry={entry} rowId={row.key} />
          <EntryTag entry={entry} />
          {entry.kind === "player" && <InjuryFlag name={name} injury={entry.injury} rowId={row.key} />}
          {queued && <span className="ss-tag ss-tag-lamp">Queued</span>}
          {mark && <GoneMark level={mark} />}
        </div>
        {entry.kind === "player" ? (
          <StatCells
            stats={entry.stats}
            position={entry.position}
            rowId={row.key}
            className={docked ? "" : "sm:ml-auto sm:w-60 sm:shrink-0"}
          />
        ) : (
          <span className="text-sm text-ink-muted">{rookieRankWords(row.approxPlace)}</span>
        )}
        {blockedBy && (
          <p id={lineId} className="text-sm text-ink-muted">
            {`Opens after ${blockedBy} is taken.`}
          </p>
        )}
      </div>
      {actions &&
        (row.draftable ? (
          <DraftButton
            name={name}
            word={word}
            allowed={allowed}
            busy={busy}
            reasonId={reasonId}
            onBlocked={onBlocked}
            onPress={() => onDraft(row)}
            rowId={row.key}
            className="shrink-0"
          />
        ) : (
          <NotYetButton
            name={name}
            describedBy={blockedBy ? lineId : undefined}
            onPress={() => {
              if (blockedBy) onNotYet(blockedBy);
            }}
            rowId={row.key}
            className="shrink-0"
          />
        ))}
    </li>
  );
}, sameRowProps);
