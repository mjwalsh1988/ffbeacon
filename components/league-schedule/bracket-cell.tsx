import type { BracketCell as Cell } from "@/lib/league-schedule/bracket";
import { BracketGame } from "./bracket-game";
import type { GameContext, Layout } from "./bracket-shared";

/**
 * One row of a round: a game with its connector lines, or a bye. A losers
 * bracket draws every line dashed. Server component.
 */
export function BracketCell({
  cell,
  layout,
  dashed,
  rail,
  ...context
}: {
  cell: Cell;
  layout: Layout;
  dashed: boolean;
  /** The phone rail: none for a lone row, and it stops at the last one. */
  rail: "none" | "through" | "end";
} & GameContext) {
  const style = dashed ? " border-dashed" : "";
  const bye = cell.type === "bye";
  // The tick sits higher on a bye, and the stem of the last row ends on it.
  const end = bye ? "h-[26px]" : "h-[34px]";
  const phoneRail = rail !== "none" && (
    <>
      <span
        aria-hidden="true"
        className={`${layout.stem} ${rail === "end" ? end : "-bottom-4"}${style}`}
      />
      <span aria-hidden="true" className={`${layout.tick} ${bye ? "top-6" : "top-8"}${style}`} />
    </>
  );
  if (cell.type === "bye") {
    return (
      <li className={layout.bye}>
        {phoneRail}
        <p className="w-full border border-dashed border-line px-3 py-3 text-sm text-ink-muted">
          {`${cell.team.teamName} has a bye.`}
        </p>
        {cell.feedsNext && <span aria-hidden="true" className={`${layout.out} border-line${style}`} />}
      </li>
    );
  }
  const { game } = cell;
  const top = Math.min(0, ...game.feederOffsets);
  const bottom = Math.max(0, ...game.feederOffsets);
  return (
    <li className={layout.cell}>
      {phoneRail}
      {game.feederOffsets.length > 0 && (
        <>
          <span
            aria-hidden="true"
            className={`${layout.spine}${style}`}
            // The 2px closes the corner under the lower line.
            style={{ top: `${50 + top * 100}%`, height: `calc(${(bottom - top) * 100}% + 2px)` }}
          />
          <span aria-hidden="true" className={`${layout.into}${style}`} />
        </>
      )}
      <BracketGame game={game} {...context} />
      {game.feedsNext && <span aria-hidden="true" className={`${layout.out} border-line${style}`} />}
    </li>
  );
}
