"use client";

import { memo, type ReactNode } from "react";
import {
  NO_MARKET_VALUE,
  adpStat,
  ageWords,
  beatRateNote,
  beatRateStat,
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
import { GoneMark } from "../visuals/gone-mark";
import { TrayActions, type TrayItemProps } from "./tray-actions";
import { TRAY_NAME, TRAY_UNDER_NAME } from "./tray-row";

/**
 * One player in the side tray from 1280 px (design spec 4, section 10). The name and its facts
 * are as tall as the two buttons beside them, and the figures are one line under both.
 *
 * NO PRESS AREAS MEET. An N/A is 44 px tall on a 20 px line, so the beat rate is the figure
 * under the order number and the photo, where nothing else can be pressed. A missing finish
 * stands under the name, so there it is words and not a button.
 */
export const TrayCompactRow = memo(function TrayCompactRow(props: TrayItemProps) {
  const { row, mark, queued, canQueue, actions, blockedBy, lineId } = props;
  const { entry } = row;
  return (
    <li
      className={`-ml-2 grid grid-cols-[26px_32px_minmax(0,1fr)_auto] gap-x-1.5 border-b border-l-4 border-b-line-soft py-1.5 pl-1 transition-colors duration-[180ms] hover:bg-ground motion-reduce:transition-none ${canQueue && queued ? "border-l-lamp" : "border-l-transparent"}`}
    >
      {/* Three digits keep clear of the photo at this size. */}
      <span className="ss-fig text-xs !leading-6 font-bold text-ink">{row.order ?? "None"}</span>
      <EntryPhoto entry={entry} size={32} />
      <div className="min-w-0">
        {/* The flag can be pressed 14 px to each side of its picture. */}
        <div className="flex items-start gap-x-3.5">
          <PlayerNameButton entry={entry} rowId={row.key} className={TRAY_NAME} />
          {entry.kind === "player" && (
            <span className="mr-2 shrink-0">
              <InjuryFlag name={nameOf(row)} injury={entry.injury} rowId={row.key} />
            </span>
          )}
        </div>
        {/* A shorter tag, so the line is the 20 px that the name's press area has under it. */}
        <p
          className={`flex min-h-5 flex-wrap items-center gap-x-1 whitespace-nowrap text-xs text-ink-muted [&_.ss-tag]:!px-1.5 [&_.ss-tag]:!py-[3px] ${TRAY_UNDER_NAME}`}
        >
          <EntryTag entry={entry} />{" "}
          {entry.kind === "player" ? <Facts entry={entry} /> : <span>{rookieRankWords(row.approxPlace)}</span>}
        </p>
      </div>
      {entry.kind === "player" ? (
        <Figures entry={entry} rowId={row.key}>
          {mark && <GoneMark level={mark} className="justify-self-end" />}
        </Figures>
      ) : (
        <p id={blockedBy ? lineId : undefined} className={`${LINE} col-span-2 col-start-3 text-xs text-ink-muted [&_.ss-tag]:!py-[3px]`}>
          {blockedBy
            ? `Opens after ${blockedBy} is taken.`
            : row.draftable && <span className="ss-tag ss-tag-lamp">Next up</span>}
        </p>
      )}
      {actions && (
        <div className="col-start-4 row-start-1">
          <TrayActions {...props} />
        </div>
      )}
    </li>
  );
}, sameRowProps);

const LINE = "row-start-2 min-h-5";

function Facts({ entry }: { entry: PlayerEntry }) {
  const age = ageWords(entry.ageDecimal);
  const adp = adpStat(entry.adp);
  return (
    <>
      <NflLine code={entry.nflTeam} position={entry.position} /> {age && <span>{age}</span>}{" "}
      <span>{"figure" in adp ? `ADP ${adp.figure}` : adp.words}</span>
    </>
  );
}

/** The figure, then what it is, on one line. */
function Figure({ label, more, className = "", children }: { label: string; more?: string; className?: string; children: ReactNode }) {
  return (
    <span className={`whitespace-nowrap text-xs !leading-5 ${className}`}>
      <span className="ss-fig font-bold text-ink">{children}</span>{" "}
      <span className="text-ink-muted">
        {label}
        {more && <span className="sr-only">{more}</span>}
      </span>
    </span>
  );
}

const WORDS = "whitespace-nowrap text-xs !leading-5 text-ink-muted";

/** Columns of a set width, so each figure lines up down the list. The mark is at the end. */
function Figures({ entry, rowId, children }: { entry: PlayerEntry; rowId: string; children: ReactNode }) {
  const { stats } = entry;
  const finish = finishStat(stats, entry.position);
  const ppg = pointsPerGameStat(stats);
  const note = beatRateNote(stats);
  /** A rookie, a missed season or no stats at all: one phrase for the finish and the points. */
  const phrase = !stats ? "Stats not available" : stats.missingReason !== null ? statText(finish) : null;
  return (
    <>
      <Figure label="beat" more=" rate" className={`${LINE} col-span-2 col-start-1`}>
        {note ? <NaFigure note={note} rowId={rowId} control="beat-line" /> : statText(beatRateStat(stats))}
      </Figure>
      <div className={`${LINE} col-span-2 col-start-3 grid grid-cols-[92px_86px_69px_minmax(0,1fr)] items-center gap-x-1.5`}>
        {entry.value === null ? (
          <span className={WORDS}>{NO_MARKET_VALUE}</span>
        ) : (
          <Figure label="value">{Math.round(entry.value).toLocaleString("en-US")}</Figure>
        )}
        {phrase ? (
          <span className={`${WORDS} col-span-2`}>{phrase}</span>
        ) : (
          <>
            {"figure" in finish ? (
              <Figure label="finish" more={stats?.season ? ` in ${stats.season}` : undefined}>
                {finish.figure}
              </Figure>
            ) : (
              <span className={WORDS}>No finish</span>
            )}
            {"figure" in ppg ? <Figure label="PPG">{ppg.figure}</Figure> : <span className={WORDS}>{ppg.words}</span>}
          </>
        )}
        {children}
      </div>
    </>
  );
}
