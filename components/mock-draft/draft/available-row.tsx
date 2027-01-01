"use client";

import { Fragment, memo } from "react";
import type { GoneLevel } from "@/lib/mock-draft/gone-before";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import {
  adpStat,
  ageWords,
  beatRateNote,
  beatRateStat,
  finishCellText,
  pointsPerGameStat,
  rookieRankWords,
  statText,
} from "@/lib/mock-draft/stat-words";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { dropWords } from "@/lib/mock-draft/value-steps";
import { InjuryFlag } from "../injury-flag";
import { NaFigure } from "../na-figure";
import {
  DraftButton,
  EntryPhoto,
  EntryTag,
  NflLine,
  NotYetButton,
  PlayerNameButton,
  QueueButton,
  StatCells,
} from "../player-parts";
import { BeatLine } from "../visuals/beat-line";
import { GoneMark } from "../visuals/gone-mark";
import { ValueBar } from "../visuals/value-bar";
import { nameOf } from "./use-draft-step";

/**
 * One row of the available list, and the line under it where the value drops (design spec
 * 6.4). Each pick makes new row objects, so a row is compared by what it says. It is drawn
 * again only when something on it changed. The handlers must be the same function each time.
 */

export interface AvailableRowProps {
  row: PoolViewRow;
  /** Whether he may be gone before the reader's next pick. */
  mark: GoneLevel | undefined;
  queued: boolean;
  canQueue: boolean;
  /** False for a watcher, who has no buttons. */
  actions: boolean;
  /** The rookie pick that has to go before this one. */
  blockedBy: string | undefined;
  /** The id of the line that says so. */
  lineId: string;
  /** The highest value among the players left. */
  topValue: number;
  /** Players listed above the big drop under this row, if there is one. */
  aboveDrop: number | undefined;
  columns: number;
  word: "Draft" | "Choose";
  allowed: boolean;
  busy: boolean;
  reasonId: string;
  onDraft: (row: PoolViewRow) => void;
  onBlocked: () => void;
  onToggleQueue: (row: PoolViewRow) => void;
  onNotYet: (blockedBy: string) => void;
}

const sameRow = (a: PoolViewRow, b: PoolViewRow) =>
  a === b ||
  (a.key === b.key &&
    a.entry === b.entry &&
    a.name === b.name &&
    a.order === b.order &&
    a.approxPlace === b.approxPlace &&
    a.draftable === b.draftable);

/** For memo on any row of the pool: its props match, with `row` compared by what it says. */
export function sameRowProps<Props extends { row: PoolViewRow }>(a: Props, b: Props): boolean {
  return (Object.keys(b) as (keyof Props)[]).every((key) =>
    key === "row" ? sameRow(a.row, b.row) : Object.is(a[key], b[key]),
  );
}

export const AvailableRow = memo(function AvailableRow({
  row,
  mark,
  queued,
  canQueue,
  actions,
  blockedBy,
  lineId,
  topValue,
  aboveDrop,
  columns,
  word,
  allowed,
  busy,
  reasonId,
  onDraft,
  onBlocked,
  onToggleQueue,
  onNotYet,
}: AvailableRowProps) {
  const name = nameOf(row);
  const { entry } = row;
  return (
    <Fragment>
      <tr>
        <td
          className={`ss-fig w-11 !pr-2 xl:w-14 !border-l-4 ${canQueue && queued ? "!border-l-lamp" : "!border-l-transparent"}`}
        >
          {row.order ?? <span className="text-xs">None</span>}
        </td>
        <th scope="row" abbr={name} className="!pr-3">
          <div className="flex items-start gap-3">
            <EntryPhoto entry={entry} size={48} />
            <div className="min-w-0 flex-1 font-normal normal-case">
              <div className="flex flex-wrap items-center gap-x-2">
                <PlayerNameButton entry={entry} rowId={row.key} />
                <EntryTag entry={entry} />
                {entry.kind === "player" ? (
                  <InjuryFlag name={name} injury={entry.injury} rowId={row.key} />
                ) : (
                  row.draftable && <span className="ss-tag ss-tag-lamp">Next up</span>
                )}
              </div>
              {entry.kind === "player" ? (
                <>
                  <PlayerLine entry={entry} />
                  {mark && <GoneMark level={mark} className="xl:hidden" />}
                </>
              ) : (
                <p className="text-sm text-ink-muted xl:hidden">{rookieRankWords(row.approxPlace)}</p>
              )}
              {blockedBy && (
                <p id={lineId} className="text-sm text-ink-muted">
                  {`Opens after ${blockedBy} is taken.`}
                </p>
              )}
            </div>
          </div>
          {/* Under the photo too, and two by two on a phone, so every figure can be read. */}
          {entry.kind === "player" && (
            <StatCells
              stats={entry.stats}
              position={entry.position}
              rowId={row.key}
              className="mt-1.5 font-normal normal-case xl:hidden"
              lead={
                <>
                  <ValueBar value={entry.value} top={topValue} label="Value" className="w-full max-w-24" />
                  <AdpWords adp={entry.adp} />
                </>
              }
            />
          )}
        </th>
        {entry.kind === "player" ? (
          <>
            <td className="hidden xl:table-cell">
              <ValueBar value={entry.value} top={topValue} />
              <AdpWords adp={entry.adp} />
            </td>
            {canQueue && <td className="hidden xl:table-cell">{mark && <GoneMark level={mark} />}</td>}
            <td className="ss-fig hidden text-sm font-bold xl:table-cell">
              {finishCellText(entry.stats, entry.position)}
            </td>
            <td className="ss-fig hidden !pr-4 text-sm font-bold xl:table-cell">
              {statText(pointsPerGameStat(entry.stats))}
            </td>
            <td className="ss-fig hidden text-sm font-bold xl:table-cell">
              <BeatCell stats={entry.stats} rowId={row.key} />
              <BeatLine weekly={entry.stats?.weekly} className="mt-1 block" />
            </td>
          </>
        ) : (
          <td colSpan={canQueue ? 5 : 4} className="hidden text-sm text-ink-muted xl:table-cell">
            {rookieRankWords(row.approxPlace)}
          </td>
        )}
        {actions && (
          <td className="w-px !pr-0">
            {/* One over the other where the row is full of columns, so the name keeps its room. */}
            <div className="flex w-max min-w-[94px] flex-col gap-1.5 lg:flex-row xl:flex-col min-[1440px]:flex-row">
              {row.draftable ? (
                <>
                  <DraftButton
                    name={name}
                    word={word}
                    allowed={allowed}
                    busy={busy}
                    reasonId={reasonId}
                    onBlocked={onBlocked}
                    onPress={() => onDraft(row)}
                    rowId={row.key}
                    className="!px-2"
                  />
                  {canQueue && (
                    <QueueButton
                      name={name}
                      queued={queued}
                      onToggle={() => onToggleQueue(row)}
                      rowId={row.key}
                      className="!px-2"
                    />
                  )}
                </>
              ) : (
                <NotYetButton
                  name={name}
                  describedBy={blockedBy ? lineId : undefined}
                  onPress={() => {
                    if (blockedBy) onNotYet(blockedBy);
                  }}
                  rowId={row.key}
                  className="!px-2"
                />
              )}
            </div>
          </td>
        )}
      </tr>
      {aboveDrop !== undefined && (
        <tr data-value-drop="">
          <td
            colSpan={columns}
            className="!border-b-4 !border-lamp !pb-2 !pt-2 !text-sm font-bold text-ink"
          >
            {dropWords(aboveDrop)}
          </td>
        </tr>
      )}
    </Fragment>
  );
}, sameRowProps);

function BeatCell({ stats, rowId }: { stats: PlayerEntry["stats"]; rowId: string }) {
  const note = beatRateNote(stats);
  return note ? <NaFigure note={note} rowId={rowId} /> : <>{statText(beatRateStat(stats))}</>;
}

/** Team and age. His ADP is under his value at every width. */
function PlayerLine({ entry }: { entry: PlayerEntry }) {
  const age = ageWords(entry.ageDecimal);
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
      <NflLine code={entry.nflTeam} position={entry.position} />
      {age && <span>{age}</span>}
    </p>
  );
}

function AdpWords({ adp }: { adp: number | null }) {
  const stat = adpStat(adp);
  return (
    <span className="block whitespace-nowrap text-xs font-normal text-ink-muted">
      {"figure" in stat ? `ADP ${stat.figure}` : stat.words}
    </span>
  );
}
