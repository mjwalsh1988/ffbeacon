import { markWords, stealWords } from "@/lib/mock-draft/pick-value";

/**
 * "Steal, 77 places" in the lamp color, the same wherever a steal is marked. The places are
 * placesPast, so they match the rank and the pick beside them. With it goes the measure that
 * steals are in order by (timesMark), so a list of them reads from the best down.
 */
export function StealTag({ places, times, big }: { places: number; times: number; big: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="ss-tag ss-tag-lamp">{stealWords(places, big)}</span>{" "}
      <span className="text-sm font-bold text-ink">{markWords(times)}</span>
    </span>
  );
}
