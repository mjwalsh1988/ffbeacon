/**
 * The Long Shot hero (plan 18A.5), in place of the house masthead on this one
 * page. It carries the page's only h1. Signed in, the date line names the
 * puzzle's day with a streak tag beside it when there is a streak (the word
 * is always present, never only the flame). Signed out, the date line is a
 * sign-in sentence.
 */

import { Flame } from "lucide-react";
import { LongShotMark } from "./long-shot-mark";

export function LongShotHero({
  dateLine,
  streak,
}: {
  /** "Puzzle for Saturday, November 7", or the signed-out sentence. */
  dateLine: string;
  streak: number;
}) {
  return (
    <header className="border-t-6 border-line pt-4">
      <p className="ss-kicker flex items-center gap-2">
        <LongShotMark size={28} />
        Daily rarity game
      </p>
      <h1 className="ss-display mt-3 text-[clamp(44px,6vw,84px)] text-ink">Long Shot</h1>
      <p className="mt-2 text-lg text-ink-muted">Five prompts. Rare answers win.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-base font-medium text-ink">{dateLine}</p>
        {streak > 0 && (
          <span className="ss-tag ss-tag-lamp inline-flex items-center gap-1.5">
            <Flame aria-hidden="true" className="h-3.5 w-3.5" />
            {streak} day streak
          </span>
        )}
      </div>
    </header>
  );
}
