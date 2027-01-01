"use client";

import { ConfirmDialog } from "@/components/confirm-dialog";
import type { LineupSpot } from "@/lib/mock-draft/lineup-spot";
import {
  beatRateNote,
  beatRateStat,
  finishStat,
  pointsPerGameStat,
  rookiePickName,
  statText,
} from "@/lib/mock-draft/stat-words";
import type { PoolEntry } from "@/lib/mock-draft/types";
import { nflTeamName } from "@/lib/nfl-teams";
import { positionHeading } from "@/lib/site";
import { NaFigure } from "../na-figure";
import { EntryPhoto } from "../player-parts";
import { AnnouncerOutlet } from "../room-announcer";
import { LineupCells } from "../visuals/lineup-row";

/**
 * The confirm step before a pick (design spec 6.4 and 12.2): who he is, his three figures
 * and the spot he fills (design spec 3, P12). The words are read as the dialog opens. The
 * figures sit beside them, so they are there to read and never hold up the answer.
 */
export function DraftConfirm({
  entry,
  pickNo,
  giveTo,
  spot = null,
  onConfirm,
  onCancel,
}: {
  entry: PoolEntry;
  pickNo: number | null;
  /** Set when picking for another team. */
  giveTo?: string;
  /** Where he goes on the reader's team. Null for a rookie pick or another team. */
  spot?: LineupSpot | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const name = entry.kind === "player" ? entry.name : rookiePickName(entry);
  const about =
    entry.kind === "player"
      ? `${positionHeading(entry.position, "singular")}, ${nflTeamName(entry.nflTeam) ?? entry.nflTeam ?? "Free agent"}.`
      : `A pick in the ${entry.classYear} rookie draft.`;
  const words = [about, pickNo === null ? "" : `Pick ${pickNo} overall.`, spot?.words ?? ""].filter(Boolean);
  return (
    <ConfirmDialog
      title={giveTo ? `Give ${name} to ${giveTo}?` : `Draft ${name}?`}
      description={words.join(" ")}
      confirmLabel={giveTo ? "Choose" : "Draft"}
      cancelLabel="Go back"
      announcer={
        <>
          <AnnouncerOutlet />
          <div className="mt-4 flex items-center gap-4">
            <EntryPhoto entry={entry} size={96} />
            {entry.kind === "player" && (
              <dl className="min-w-0 flex-1 space-y-1 text-sm">
                {(
                  [
                    ["Finish", finishStat(entry.stats, entry.position)],
                    ["PPG", pointsPerGameStat(entry.stats)],
                    ["Beat rate", beatRateStat(entry.stats), beatRateNote(entry.stats)],
                  ] as const
                ).map(([label, value, note]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3 border-b border-line-soft pb-1">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className={`text-balance text-right font-bold text-ink ${note || "figure" in value ? "ss-fig" : ""}`}>
                      {note ? <NaFigure note={note} /> : statText(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          {spot && <LineupCells starters={spot.starters} markIndex={spot.index} className="mt-4" />}
        </>
      }
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
