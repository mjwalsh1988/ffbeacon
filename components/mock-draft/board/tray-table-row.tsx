"use client";

import { memo } from "react";
import {
  adpStat,
  ageWords,
  beatRateNote,
  beatRateStat,
  finishCellText,
  finishStat,
  pointsPerGameStat,
  rookieRankWords,
  statText,
} from "@/lib/mock-draft/stat-words";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { sameRowProps } from "../draft/available-row";
import { nameOf } from "../draft/use-draft-step";
import { InjuryFlag } from "../injury-flag";
import { NaFigure } from "../na-figure";
import { EntryPhoto, EntryTag, NflLine, PlayerNameButton } from "../player-parts";
import { BeatLine } from "../visuals/beat-line";
import { GoneMark } from "../visuals/gone-mark";
import { ValueBar } from "../visuals/value-bar";
import { TrayActions, type TrayItemProps } from "./tray-actions";
import { NO_FINISH } from "./tray-figures";
import { TRAY_NAME, TRAY_UNDER_NAME } from "./tray-row";

/**
 * One player in the wide tray and the bottom tray, as a table row (design spec 4, 1.5). It
 * is drawn again only when something on it changed.
 */

export interface TrayTableRowProps extends TrayItemProps {
  /** The highest value among the players left, for the value bar. */
  topValue: number;
  /** The table has a Next pick column from 1440 px. Under that the mark is beneath the name. */
  nextPick: boolean;
  /** There is room for the mark beside the team and age, so the row has no third line. */
  markBeside: boolean;
  /** Beside the board: shorter rows, and at 1280 px the name has the photo's room. */
  tightName: boolean;
}

/** The wide tray sets 4 px on its rows, which have three lines. */
const CELL_Y = "!py-[var(--md-cell-y,6px)]";
export const TRAY_CELL = `${CELL_Y} !pl-0 !pr-2`;
export const NEXT_PICK_CELL = "hidden min-[1440px]:table-cell";

export const TrayTableRow = memo(function TrayTableRow(props: TrayTableRowProps) {
  const { row, mark, queued, canQueue, actions, blockedBy, lineId, topValue, nextPick, markBeside, tightName } = props;
  const name = nameOf(row);
  const { entry } = row;
  return (
    <tr
      className={`transition-colors duration-[180ms] hover:bg-ground motion-reduce:transition-none ${tightName ? "[--md-cell-y:4px]" : ""}`}
    >
      <td
        className={`ss-fig !border-l-4 ${CELL_Y} !pl-1 !pr-0 align-top font-bold text-ink ${canQueue && queued ? "!border-l-lamp" : "!border-l-transparent"}`}
      >
        {row.order ?? <span className="text-xs">None</span>}
      </td>
      <th scope="row" abbr={name} className={`${TRAY_CELL} align-top`}>
        <div className="flex items-start gap-2 font-normal normal-case">
          <span className={tightName ? "hidden min-[1366px]:block" : "block"}>
            <EntryPhoto entry={entry} size={32} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-x-3.5">
              <PlayerNameButton entry={entry} rowId={row.key} className={TRAY_NAME} />
              {entry.kind === "player" && (
                <span className="shrink-0">
                  <InjuryFlag name={name} injury={entry.injury} rowId={row.key} />
                </span>
              )}
            </div>
            <div className={TRAY_UNDER_NAME}>
              <p className="flex min-h-5 flex-wrap items-center gap-x-1.5 text-xs text-ink-muted [&_.ss-tag]:!py-[3px]">
                <EntryTag entry={entry} />{" "}
                {entry.kind === "player" ? (
                  <>
                    <NflLine code={entry.nflTeam} position={entry.position} />{" "}
                    {ageWords(entry.ageDecimal) && (
                      <span className="whitespace-nowrap">{ageWords(entry.ageDecimal)}</span>
                    )}
                    {markBeside && mark && (
                      <span className={nextPick ? "min-[1440px]:hidden" : undefined}>
                        <GoneMark level={mark} />
                      </span>
                    )}
                  </>
                ) : (
                  row.draftable && <span className="ss-tag ss-tag-lamp">Next up</span>
                )}
              </p>
              {/* Kept with no mark too, as marks come and go between turns. */}
              {entry.kind === "player" && canQueue && !markBeside && (
                <p className="min-h-5 text-xs">
                  {mark && <GoneMark level={mark} />}
                </p>
              )}
              {blockedBy && (
                <p id={lineId} className="text-xs text-ink-muted">
                  {`Opens after ${blockedBy} is taken.`}
                </p>
              )}
            </div>
          </div>
        </div>
      </th>
      {entry.kind === "player" ? (
        <PlayerCells entry={entry} rowId={row.key} topValue={topValue}>
          {nextPick && <td className={`${TRAY_CELL} ${NEXT_PICK_CELL}`}>{mark && <GoneMark level={mark} />}</td>}
        </PlayerCells>
      ) : (
        // The Next pick column comes and goes with the screen, and a cell cannot span one that is hidden.
        <>
          <td colSpan={4} className={`${TRAY_CELL} !text-xs text-ink-muted`}>
            {rookieRankWords(row.approxPlace)}
          </td>
          {nextPick && <td className={`${TRAY_CELL} ${NEXT_PICK_CELL}`} />}
        </>
      )}
      {actions && (
        <td className={`!px-0 ${CELL_Y}`}>
          <TrayActions {...props} />
        </td>
      )}
    </tr>
  );
}, sameRowProps);

function PlayerCells({
  entry,
  rowId,
  topValue,
  children,
}: {
  entry: PlayerEntry;
  rowId: string;
  topValue: number;
  children: React.ReactNode;
}) {
  const { stats } = entry;
  const adp = adpStat(entry.adp);
  const finish = finishStat(stats, entry.position);
  const note = beatRateNote(stats);
  const phrase = !stats ? "Stats not available" : stats.missingReason !== null ? statText(finish) : null;
  const figure = `ss-fig ${TRAY_CELL} whitespace-nowrap font-bold text-ink`;
  return (
    <>
      <td className={TRAY_CELL}>
        <ValueBar value={entry.value} top={topValue} className="w-full" />
        <span className="block whitespace-nowrap text-xs text-ink-muted">
          {"figure" in adp ? `ADP ${adp.figure}` : adp.words}
        </span>
      </td>
      {children}
      {phrase ? (
        <td colSpan={2} className={`${TRAY_CELL} !text-xs text-ink-muted`}>
          {phrase}
        </td>
      ) : (
        <>
          <td className={figure}>
            {"figure" in finish ? (
              finishCellText(stats, entry.position)
            ) : (
              <NaFigure note={NO_FINISH} rowId={rowId} control="finish" />
            )}
          </td>
          <td className={`${figure} !whitespace-normal`}>{statText(pointsPerGameStat(stats))}</td>
        </>
      )}
      <td className={figure}>
        {note ? <NaFigure note={note} rowId={rowId} /> : statText(beatRateStat(stats))}
        <BeatLine weekly={stats?.weekly} className="mt-1 block max-w-full" />
      </td>
    </>
  );
}
