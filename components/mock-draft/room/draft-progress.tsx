/**
 * How far the draft is, as a thin line with a mark at each round (design spec 3, P14).
 * The clock band says the round and pick in words, so this is hidden from screen readers.
 */
export function DraftProgress({ made, rounds, totalPicks }: { made: number; rounds: number; totalPicks: number }) {
  return (
    <div aria-hidden="true" data-draft-progress="" className="relative mt-1 h-1 overflow-hidden bg-line-soft">
      <div
        className="h-full origin-left bg-violet-ink duration-300 motion-safe:transition-transform"
        style={{ transform: `scaleX(${totalPicks > 0 ? (made / totalPicks).toFixed(4) : 0})` }}
      />
      {Array.from({ length: Math.max(0, rounds - 1) }, (_, index) => (
        <span
          key={index}
          className="absolute inset-y-0 w-0.5 bg-ground"
          style={{ left: `${((index + 1) / rounds) * 100}%` }}
        />
      ))}
    </div>
  );
}
