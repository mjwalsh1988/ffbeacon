import type { ReactNode } from "react";
import {
  beatRateNote,
  beatRateStat,
  finishStat,
  pointsPerGameStat,
  statText,
} from "@/lib/mock-draft/stat-words";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { NaFigure } from "../na-figure";

/**
 * The figures of a two strip tray card in columns of a set width, so they line up down the list. Each
 * is one text node with its label under it.
 */

export const NO_FINISH = "His finish is not available.";

function Figure({ label, more, children }: { label: string; more?: string; children: ReactNode }) {
  return (
    <span className="min-w-0">
      <span className="ss-fig block whitespace-nowrap text-sm font-bold text-ink">{children}</span>{" "}
      <span className="ss-label block text-ink-muted">
        {label}
        {more && <span className="sr-only">{more}</span>}
      </span>
    </span>
  );
}

export function TrayFigures({ entry, rowId }: { entry: PlayerEntry; rowId: string }) {
  const { stats } = entry;
  const finish = finishStat(stats, entry.position);
  const ppg = pointsPerGameStat(stats);
  const note = beatRateNote(stats);
  /** A rookie, a missed season or no stats at all: one phrase for the finish and the points. */
  const phrase = !stats ? "Stats not available" : stats.missingReason !== null ? statText(finish) : null;
  return (
    <div className="grid shrink-0 grid-cols-[54px_42px_36px] items-start gap-x-2.5 max-[389px]:gap-x-1.5">
      {phrase ? (
        <span className="col-span-2 text-xs text-ink-muted">{phrase}</span>
      ) : (
        <>
          <Figure label="Finish" more={stats?.season ? ` in ${stats.season}` : undefined}>
            {"figure" in finish ? finish.figure : <NaFigure note={NO_FINISH} rowId={rowId} control="finish" fromTop />}
          </Figure>
          {"figure" in ppg ? (
            <Figure label="PPG">{ppg.figure}</Figure>
          ) : (
            <span className="text-xs text-ink-muted">{ppg.words}</span>
          )}
        </>
      )}
      <Figure label="Beat" more=" rate">
        {note ? <NaFigure note={note} rowId={rowId} control="beat-line" fromTop /> : statText(beatRateStat(stats))}
      </Figure>
    </div>
  );
}
