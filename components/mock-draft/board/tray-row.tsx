"use client";

import { memo } from "react";
import { NO_MARKET_VALUE, adpStat, ageWords, rookieRankWords } from "@/lib/mock-draft/stat-words";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { sameRowProps } from "../draft/available-row";
import { nameOf } from "../draft/use-draft-step";
import { InjuryFlag } from "../injury-flag";
import { EntryPhoto, EntryTag, NflLine, PlayerNameButton } from "../player-parts";
import { GoneMark } from "../visuals/gone-mark";
import { TrayActions, type TrayItemProps } from "./tray-actions";
import { TrayFigures } from "./tray-figures";

/**
 * One player in the phone tray and the side tray under 1280 px, as a card of two strips (design
 * spec 4, 1.4). A wider side tray draws tray-compact-row.tsx. Like a row of the Draft view it is drawn again only when something on it changed.
 */

/** 44 px to press. The facts are pulled up over the 20 px under the name and let presses through. */
export const TRAY_NAME = "inline-flex min-w-0 items-start pb-5";
export const TRAY_UNDER_NAME = "pointer-events-none relative -mt-5";

export const TrayRow = memo(function TrayRow(props: TrayItemProps) {
  const { row, mark, queued, canQueue, actions, blockedBy, lineId } = props;
  const name = nameOf(row);
  const { entry } = row;
  return (
    <li
      className={`-ml-2 border-b border-l-4 border-b-line-soft py-1.5 pl-1 transition-colors duration-[180ms] hover:bg-ground motion-reduce:transition-none ${canQueue && queued ? "border-l-lamp" : "border-l-transparent"}`}
    >
      <div className="grid grid-cols-[32px_40px_minmax(0,1fr)] gap-x-2">
        <span className="ss-fig text-sm font-bold text-ink">
          {row.order ?? <span className="text-xs">None</span>}
        </span>
        <EntryPhoto entry={entry} size={40} />
        <div className="min-w-0">
          <div className="flex items-start gap-x-2">
            <PlayerNameButton entry={entry} rowId={row.key} className={TRAY_NAME} />
            <EntryTag entry={entry} />
            {entry.kind === "player" && (
              <span className="shrink-0">
                <InjuryFlag name={name} injury={entry.injury} rowId={row.key} />
              </span>
            )}
          </div>
          <div className={TRAY_UNDER_NAME}>
            {entry.kind === "player" ? (
              <Facts entry={entry} mark={mark} />
            ) : (
              <p className="min-h-5 text-xs text-ink-muted">{rookieRankWords(row.approxPlace)}</p>
            )}
          </div>
        </div>
      </div>
      <div className="mt-1 flex min-h-11 items-start gap-2 max-[359px]:flex-wrap">
        {entry.kind === "player" ? (
          <TrayFigures entry={entry} rowId={row.key} />
        ) : blockedBy ? (
          <p id={lineId} className="min-w-0 self-center text-xs text-ink-muted">
            {`Opens after ${blockedBy} is taken.`}
          </p>
        ) : (
          row.draftable && <span className="ss-tag ss-tag-lamp self-center">Next up</span>
        )}
        {actions && <TrayActions {...props} />}
      </div>
    </li>
  );
}, sameRowProps);

/** Always as tall with a mark as without one, as marks come and go between turns. */
function Facts({ entry, mark }: { entry: PlayerEntry; mark: TrayItemProps["mark"] }) {
  const age = ageWords(entry.ageDecimal);
  const adp = adpStat(entry.adp);
  const team = <NflLine code={entry.nflTeam} position={entry.position} />;
  const adpLine = <span className="whitespace-nowrap">{"figure" in adp ? `ADP ${adp.figure}` : adp.words}</span>;
  const line = "flex flex-wrap items-center gap-x-2 text-xs text-ink-muted";
  return (
    <div className="min-h-10">
      <p className={`min-h-5 ${line}`}>
        {team} {age && <span className="whitespace-nowrap">{age}</span>}{" "}
        <span className="whitespace-nowrap">
          {entry.value === null ? NO_MARKET_VALUE : `Value ${Math.round(entry.value).toLocaleString("en-US")}`}
        </span>
      </p>
      <p className={`min-h-5 ${line}`}>
        {adpLine} {mark && <GoneMark level={mark} />}
      </p>
    </div>
  );
}
