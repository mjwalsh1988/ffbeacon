import { memo } from "react";
import { PositionChip } from "@/components/position-chip";
import { currentRun, recentPicks, runWords } from "@/lib/mock-draft/position-run";
import type { RoomPick } from "@/lib/mock-draft/types";

const SHOWN = 12;

/** The height of the strip with a run on: two lines on a phone, one from sm. */
export const RUN_STRIP_SPACE = "min-h-[54px] sm:min-h-6 xl:min-h-9";

/**
 * The last picks as position tags, newest at the right, and a line when one position is
 * being taken in a run (design spec 3, P11). The tags repeat the board and the log, so
 * they are hidden from screen readers. The line is text, and the room says it once.
 *
 * It is the same height with a run and without one. The tags give way to the line: the
 * oldest that have no room wrap to a second row, which is not drawn.
 */
export const RunStrip = memo(function RunStrip({ picks }: { picks: readonly RoomPick[] }) {
  const last = recentPicks(picks, SHOWN).reverse();
  if (last.length === 0) return null;
  const run = currentRun(picks);
  return (
    <div className={`flex min-w-0 flex-wrap content-start items-center gap-x-4 gap-y-2 sm:flex-nowrap ${RUN_STRIP_SPACE}`}>
      <span aria-hidden="true" className="flex min-w-0 basis-full items-center gap-2 sm:flex-1 sm:basis-0">
        <span className="ss-label shrink-0 text-ink-subtle">Last picks</span>
        <span className="flex h-[23px] min-w-0 flex-1 flex-row-reverse flex-wrap justify-end gap-1 overflow-hidden">
          {last.map((pick, index) => (
            <span key={pick.pickNo} className={`inline-flex shrink-0 ${index === 0 ? "md-cell-in" : ""}`}>
              {pick.kind === "player" ? (
                <PositionChip position={pick.position} spoken="none" />
              ) : (
                <span className="ss-tag ss-tag-dashed">Pick</span>
              )}
            </span>
          ))}
        </span>
      </span>
      {run && <span className="ss-tag ss-tag-violet max-sm:whitespace-normal sm:shrink-0 xl:text-sm">{runWords(run)}</span>}
    </div>
  );
});
