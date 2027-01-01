import { rangeBar, realDraftsWords, roomPicks, roomPicksNote } from "@/lib/mock-draft/market-words";
import type { RealDrafts } from "@/lib/mock-draft/types";

/**
 * Where real startup drafts took him, in the room's own pick numbers: a sentence, the
 * middle pick, and a bar from his earliest pick to his latest. The two lines say all the
 * bar shows, so the bar is hidden from screen readers. Nothing at all without enough drafts.
 */
export function DraftRange({ drafts, teams }: { drafts: RealDrafts | undefined; teams: number }) {
  if (!drafts) return null;
  const picks = roomPicks(drafts, teams);
  const bar = rangeBar(picks, teams);
  return (
    <div className="mt-5">
      <h4 className="ss-label text-ink-subtle">Where real drafts take him</h4>
      <p className="mt-2 text-sm text-ink">{realDraftsWords(picks)}</p>
      <p className="mt-1 text-sm text-ink">{bar.middleWords}</p>
      <div aria-hidden="true" className="mt-3">
        <div className="relative h-5 border border-line bg-wash">
          <span
            className="absolute inset-y-0 min-w-1 bg-violet"
            // Never past the right end, where the smallest width would hang outside.
            style={{ left: `min(${bar.left.toFixed(1)}%, calc(100% - 4px))`, width: `${bar.width.toFixed(1)}%` }}
          />
          <span
            className="absolute -inset-y-1 w-1 border border-ink bg-lamp"
            style={{ left: `calc(${bar.middle.toFixed(1)}% - 2px)` }}
          />
        </div>
        <div className="ss-fig mt-2 flex justify-between gap-2 text-[11px] text-ink-muted">
          <span>Pick 1</span>
          <span>{`Pick ${bar.end}`}</span>
        </div>
      </div>
      <p className="mt-2 text-sm text-ink-muted">{roomPicksNote(teams)}</p>
    </div>
  );
}
