import type { CSSProperties } from "react";
import { Panel } from "@/components/dashboard-panel";
import type { BracketCell, BracketStyle, BracketView } from "@/lib/league-schedule/bracket";
import { ownerLine } from "@/lib/team-label";
import { BracketGame } from "./bracket-game";
import { CHIP } from "./format";

/**
 * One bracket: who is in it, then its rounds. Server component.
 *
 * ONE DOM AT EVERY SIZE
 *   An ordered list of rounds, stacked on a phone and laid out as one column
 *   per round from lg (from xl for three or more rounds). The games of a round share equal rows, so a game sits
 *   between the two that feed it, and the connector lines are decoration drawn
 *   only where the bracket links one game to another.
 */

const TITLE: Record<BracketStyle, string> = {
  championship: "Championship bracket",
  toilet: "Toilet bowl",
  consolation: "Consolation bracket",
};

const RULE: Record<BracketStyle, string> = {
  championship: "The winner of each game moves on. The winner of the final is the champion.",
  toilet: "The lower score moves on. The last team left finishes last.",
  consolation: "The higher score moves on. These games decide places below the playoff field.",
};

/** Three columns are wider than the content column at lg, so they wait for xl. */
const LAYOUT = {
  lg: {
    list: "space-y-8 lg:grid lg:gap-x-8 lg:space-y-0 lg:[grid-template-columns:repeat(var(--rounds),minmax(15rem,1fr))] lg:[grid-template-rows:auto_1fr_auto]",
    round: "min-w-0 lg:row-span-3 lg:grid lg:[grid-template-rows:subgrid]",
    games: "mt-3 space-y-4 lg:grid lg:auto-rows-fr lg:space-y-0",
    bye: "lg:flex lg:items-center lg:py-2",
    cell: "relative lg:flex lg:items-center lg:py-2",
    spine: "absolute -left-4 hidden border-l border-line lg:block",
    into: "absolute -left-4 top-1/2 hidden w-4 border-t border-line lg:block",
    out: "absolute -right-4 top-1/2 hidden w-4 border-t border-line lg:block",
  },
  xl: {
    list: "space-y-8 xl:grid xl:gap-x-8 xl:space-y-0 xl:[grid-template-columns:repeat(var(--rounds),minmax(15rem,1fr))] xl:[grid-template-rows:auto_1fr_auto]",
    round: "min-w-0 xl:row-span-3 xl:grid xl:[grid-template-rows:subgrid]",
    games: "mt-3 space-y-4 xl:grid xl:auto-rows-fr xl:space-y-0",
    bye: "xl:flex xl:items-center xl:py-2",
    cell: "relative xl:flex xl:items-center xl:py-2",
    spine: "absolute -left-4 hidden border-l border-line xl:block",
    into: "absolute -left-4 top-1/2 hidden w-4 border-t border-line xl:block",
    out: "absolute -right-4 top-1/2 hidden w-4 border-t border-line xl:block",
  },
};

type Layout = (typeof LAYOUT)["lg"];

type Links = {
  sleeperLeagueId: string;
  linkUsername: string | null;
  ownRosterId: number | null;
};

export function BracketSection({ view, ...links }: { view: BracketView } & Links) {
  const id = view.style === "championship" ? "bracket-championship" : "bracket-losers";

  return (
    <Panel id={id} title={TITLE[view.style]} helper={RULE[view.style]}>
      {view.state !== "ready" ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          {view.state === "not_started"
            ? `The bracket is set when the playoffs start in week ${view.playoffWeekStart}.`
            : view.state === "failed"
              ? "We could not read this bracket from Sleeper. Open the page again in a few minutes."
              : view.style === "championship"
                ? "Sleeper has no bracket for this league."
                : `This league has no ${TITLE[view.style].toLowerCase()}.`}
        </p>
      ) : (
        <Ready id={id} view={view} {...links} />
      )}
    </Panel>
  );
}

function Ready({ id, view, ...links }: { id: string; view: BracketView } & Links) {
  const rounds = view.rounds.length;
  const layout = rounds > 2 ? LAYOUT.xl : LAYOUT.lg;
  // Four or more columns can be wider than the page at any size.
  const scrolls = rounds > 3;
  // With no seed at all, say so once instead of on every team.
  const seeded =
    view.style === "championship" && view.entrants.some((entrant) => entrant.seed !== null);
  const list = (
    <ol
      className={layout.list}
      style={{ "--rounds": rounds } as CSSProperties}
    >
      {view.rounds.map((round) => (
        <li
          key={round.round}
          className={layout.round}
        >
          <h3 className="ss-display text-[22px] text-ink">{round.label}</h3>
          <ul role="list" className={layout.games}>
            {round.cells.map((cell) => (
              <Cell
                key={cell.type === "game" ? `game-${cell.game.number}` : `bye-${cell.team.rosterId}`}
                cell={cell}
                layout={layout}
                {...links}
              />
            ))}
          </ul>
          {round.places.length > 0 && (
            <div className="mt-6">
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
                    <BracketGame game={game} {...links} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <h3 className="ss-display text-[22px] text-ink">Who is in it</h3>
      {view.style === "championship" && !seeded && (
        <p className="mt-2 text-sm text-ink-muted">Seeds are not available for this bracket.</p>
      )}
      <ul role="list" className="mt-3 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
        {view.entrants.map((entrant) => {
          const { team } = entrant;
          const owner = ownerLine(team.teamName, team.ownerHandle);
          const own = team.rosterId === links.ownRosterId;
          return (
            <li
              key={team.rosterId}
              className={`border-b border-line-soft px-2 py-2 text-sm ${own ? "ss-row-mine" : ""}`}
            >
              {seeded && (
                <p className="ss-kicker">
                  {entrant.seed === null ? "Seed not available" : `Seed ${entrant.seed}`}
                </p>
              )}
              <p className="break-words font-semibold text-ink">{team.teamName}</p>
              {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
              <p className="text-xs text-ink-muted">{entrant.status}</p>
              {own && <p className="mt-1"><span className={CHIP}>Your team</span></p>}
            </li>
          );
        })}
      </ul>
      <div className="mt-8">
        {scrolls ? (
          <div
            role="region"
            aria-label={`${TITLE[view.style]} rounds`}
            tabIndex={0}
            className="ss-scroll overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {list}
          </div>
        ) : (
          list
        )}
      </div>
    </>
  );
}

function Cell({ cell, layout, ...links }: { cell: BracketCell; layout: Layout } & Links) {
  if (cell.type === "bye") {
    return (
      <li className={layout.bye}>
        <p className="w-full border border-dashed border-line px-3 py-2 text-sm text-ink-muted">
          {cell.team.teamName} has a bye.
        </p>
      </li>
    );
  }
  const { game } = cell;
  const top = Math.min(0, ...game.feederOffsets);
  const bottom = Math.max(0, ...game.feederOffsets);
  return (
    <li className={layout.cell}>
      {game.feederOffsets.length > 0 && (
        <>
          <span
            aria-hidden="true"
            className={layout.spine}
            style={{ top: `${50 + top * 100}%`, height: `${(bottom - top) * 100}%` }}
          />
          <span aria-hidden="true" className={layout.into} />
        </>
      )}
      <BracketGame game={game} {...links} />
      {game.feedsNext && (
        <span aria-hidden="true" className={layout.out} />
      )}
    </li>
  );
}
