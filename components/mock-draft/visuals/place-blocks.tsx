/**
 * A place among the teams as a row of blocks, first place at the left. The place is
 * always written beside it, so the row is decoration.
 */
export function PlaceBlocks({ place, teams, className = "" }: { place: number; teams: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`flex gap-1 ${className}`}>
      {Array.from({ length: teams }, (_, index) => (
        <span
          key={index}
          className={`h-7 min-w-0 flex-1 border ${index + 1 === place ? "border-lamp bg-lamp" : "border-line"}`}
        />
      ))}
    </span>
  );
}
