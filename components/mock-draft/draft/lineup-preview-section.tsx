import { useMemo } from "react";
import { previewLineup } from "@/lib/mock-draft/lineup-preview";
import type { LineupSlots, PlayerEntry, RoomPick } from "@/lib/mock-draft/types";
import { EntryPhoto, OpenHole } from "../player-parts";
import { LineupCells } from "../visuals/lineup-row";

/**
 * The reader's starters with this player in, before he is drafted. The sentences say where
 * he would play and what is still open. The list behind the disclosure is every spot, with
 * New written beside him.
 */
export function LineupPreviewSection({
  entry,
  lineup,
  picks,
}: {
  entry: PlayerEntry;
  lineup: LineupSlots;
  /** The reader's own picks. */
  picks: readonly RoomPick[];
}) {
  const preview = useMemo(() => previewLineup(lineup, picks, entry), [lineup, picks, entry]);
  return (
    <section>
      <h3 className="ss-display border-b border-line pb-3 text-2xl text-ink">Try him in your lineup</h3>
      <p className="mt-3 font-semibold text-ink">{preview.words}</p>
      <p className="mt-1 text-sm text-ink-muted">{preview.openWords}</p>
      <LineupCells starters={preview.starters} markIndex={preview.index} className="mt-3" />
      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-bold text-ink underline underline-offset-4">
          <span aria-hidden="true" className="group-open:hidden">
            +
          </span>
          <span aria-hidden="true" className="hidden group-open:inline">
            -
          </span>
          <span>Show your starters with him in</span>
        </summary>
        <ul role="list">
          {preview.starters.map((spot) => (
            <li
              key={spot.label}
              className={`flex min-h-11 items-center gap-2.5 border-b border-line-soft py-1.5 ${spot.isNew ? "bg-wash" : ""}`}
            >
              <span className="ss-label w-24 shrink-0">{spot.label}</span>
              {spot.player ? (
                <>
                  <EntryPhoto entry={spot.isNew ? entry : spot.player} size={28} />
                  <span className="min-w-0 break-words font-bold text-ink">{spot.player.name}</span>
                  {spot.isNew && <span className="ss-tag ss-tag-lamp">New</span>}
                </>
              ) : (
                <>
                  <OpenHole size={28} />
                  <span className="text-ink-subtle">Open</span>
                </>
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
