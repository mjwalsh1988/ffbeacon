/**
 * A corner of a draft board, 120 by 64 px, as a hint of the room beside the words that
 * point at it (design spec 3, P20). Positions only, so it shows no draft that took place.
 * It is decoration, and left off on a phone, where the words need the width.
 */

const FILLS: Record<string, string> = {
  QB: "bg-ink text-ground",
  RB: "bg-violet text-on-violet",
  WR: "bg-wash text-ink",
  TE: "bg-lamp text-on-lamp",
};

/** Three rounds of four teams. Null is a pick still to come. */
const CELLS: readonly (string | null)[] = ["QB", "WR", "RB", "QB", "WR", "TE", "WR", "RB", "RB", "QB", null, null];

export function BoardStrip({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`hidden h-16 w-[120px] shrink-0 grid-cols-4 grid-rows-3 gap-px border border-line bg-line sm:grid ${className}`}
    >
      {CELLS.map((position, index) => (
        <span
          key={index}
          className={`ss-fig flex items-center justify-center text-[10px] font-semibold leading-none ${position ? FILLS[position] : "bg-ground"}`}
        >
          {position}
        </span>
      ))}
    </span>
  );
}
