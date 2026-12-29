import type { CSSProperties } from "react";
import { ROW_WEIGHT, type BracketView } from "@/lib/league-schedule/bracket";
import { BracketCell } from "./bracket-cell";
import { BracketGame } from "./bracket-game";
import { LAYOUT, TITLE, type GameContext } from "./bracket-shared";

/**
 * The rounds of one bracket. Server component.
 *
 * ONE DOM AT EVERY SIZE
 *   An ordered list of rounds, stacked on a phone and laid out as one column
 *   per round from lg (from xl for three or more rounds). The rows of a column
 *   are weighted (a bye is shorter than a game), and the connector lines are
 *   decoration drawn only where one game leads to another.
 */
export function BracketRounds({
  id,
  view,
  ...context
}: { id: string; view: BracketView } & GameContext) {
  const rounds = view.rounds.length;
  const layout = rounds > 2 ? LAYOUT.xl : LAYOUT.lg;
  const dashed = view.style !== "championship";
  // Four or more columns can be wider than the page at any size.
  const scrolls = rounds > 3;
  const list = (
    <ol className={layout.list} style={{ "--rounds": rounds } as CSSProperties}>
      {view.rounds.map((round) => {
        // "Final, weeks 16 and 17": the name, then the weeks.
        const [name, ...weeks] = round.label.split(", ");
        const count = round.cells.length;
        const tracks = round.cells.map((cell) => `${ROW_WEIGHT[cell.type]}fr`).join(" ");
        return (
          <li key={round.round} className={layout.round}>
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 bg-wash px-4 py-3">
              <span className="ss-display text-[24px] text-ink">{name}</span>
              <span className="sr-only">, </span>
              <span className="ss-label text-ink-muted">{weeks.join(", ")}</span>
            </h3>
            <ul
              role="list"
              className={`${layout.games}${count > 1 ? ` ${layout.indent}` : ""}`}
              style={{ "--row-tracks": tracks } as CSSProperties}
            >
              {round.cells.map((cell, index) => (
                <BracketCell
                  key={
                    cell.type === "game" ? `game-${cell.game.number}` : `bye-${cell.team.rosterId}`
                  }
                  cell={cell}
                  layout={layout}
                  dashed={dashed}
                  rail={count === 1 ? "none" : index === count - 1 ? "end" : "through"}
                  {...context}
                />
              ))}
            </ul>
            {round.places.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <p id={`${id}-places-${round.round}`} className="ss-kicker">
                  Games for places
                </p>
                <ul
                  role="list"
                  aria-labelledby={`${id}-places-${round.round}`}
                  className="mt-2 space-y-4"
                >
                  {round.places.map((game) => (
                    <li key={game.number}>
                      <BracketGame game={game} {...context} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );

  if (!scrolls) return list;
  return (
    <div
      role="region"
      aria-label={`${TITLE[view.style]} rounds`}
      tabIndex={0}
      className="ss-scroll overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {list}
    </div>
  );
}
