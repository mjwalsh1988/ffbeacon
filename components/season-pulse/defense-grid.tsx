"use client";

/**
 * Fantasy points allowed by position: thirty-two defenses against
 * quarterbacks, running backs, wide receivers and tight ends.
 *
 * EVERY CELL PRINTS ITS NUMBER AND ITS RANK. The fill repeats the rank (lamp
 * for a defense that gives up a lot to the position, flare for one that gives
 * up little, the wash for the next band either side, with bold and italic as
 * well) and never stands in for it, so the grid reads the same in grayscale
 * and to a screen reader.
 *
 * SORTABLE BY COLUMN. Each column header is a button; aria-sort on the header
 * says which column the rows are ordered by and in which direction, and the
 * change is announced through the caption's live region.
 *
 * THE FIGURE IS RAW. It is points allowed per game to the startable players at
 * a position, this season, not adjusted for the offenses a defense has faced.
 * The projection path applies a schedule-adjusted, shrunk version of this
 * (lib/calculate-defense-splits.ts); the note under the grid says so, because
 * the two can disagree about a team in September.
 *
 * Five columns fit most phones. On the narrowest the table scrolls sideways
 * inside its own focusable region, so the last column is never clipped.
 */

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { positionNoun } from "@/lib/site";
import { MATCHUP_POSITIONS, teamNickname } from "@/lib/season-pulse/games";
import type { DefenseVsPositionRow, SeasonPosition } from "@/lib/season-pulse/types";

type SortKey = "team" | SeasonPosition;

function tint(rank: number, teams: number): string {
  // Flat fills only, each with its own text pair. The rank printed in every
  // cell is the real signal; the fill, weight and slant only repeat it.
  if (rank <= 3) return "bg-lamp text-on-lamp font-bold";
  if (rank <= 8) return "bg-wash font-semibold";
  if (rank > teams - 3) return "bg-flare text-on-flare font-bold italic";
  if (rank > teams - 8) return "bg-wash italic";
  return "";
}

function SortIcon({ column, sortKey, descending }: { column: SortKey; sortKey: SortKey; descending: boolean }) {
  if (column !== sortKey) return <ArrowUpDown aria-hidden="true" className="h-3 w-3 opacity-60" />;
  return descending ? (
    <ArrowDown aria-hidden="true" className="h-3 w-3" />
  ) : (
    <ArrowUp aria-hidden="true" className="h-3 w-3" />
  );
}

export function DefenseGrid({ rows, scoringLabel }: { rows: DefenseVsPositionRow[]; scoringLabel: string }) {
  const [sortKey, setSortKey] = useState<SortKey>("team");
  const [descending, setDescending] = useState(false);
  const teams = rows.length;

  const sorted = useMemo(() => {
    const list = [...rows];
    if (sortKey === "team") {
      list.sort((a, b) => a.name.localeCompare(b.name));
      if (descending) list.reverse();
      return list;
    }
    // Rank 1 allows the most. "Descending" here means most points first.
    list.sort((a, b) => (a.cells[sortKey]?.rank ?? 99) - (b.cells[sortKey]?.rank ?? 99));
    if (!descending) list.reverse();
    return list;
  }, [rows, sortKey, descending]);

  const choose = (key: SortKey) => {
    if (key === sortKey) {
      setDescending((d) => !d);
    } else {
      setSortKey(key);
      // A position opens on the most generous defense; team opens A to Z.
      setDescending(key !== "team");
    }
  };

  const sortWords =
    sortKey === "team"
      ? `team name, ${descending ? "Z to A" : "A to Z"}`
      : `points allowed to ${positionNoun(sortKey, "plural")}, ${descending ? "most first" : "fewest first"}`;

  if (rows.length === 0) {
    return (
      <p className="ss-rule-section py-6 text-sm text-ink-muted">
        Points allowed by position are rebuilt after each week&apos;s games and are not available yet this season.
      </p>
    );
  }

  const ariaSort = (key: SortKey): "ascending" | "descending" | "none" =>
    key !== sortKey ? "none" : descending ? "descending" : "ascending";

  return (
    <div>
      <p role="status" aria-live="polite" className="sr-only">{`Sorted by ${sortWords}.`}</p>
      <div
        role="region"
        aria-label="Points allowed by position table"
        tabIndex={0}
        className="ss-scroll overflow-x-auto"
      >
        <table className="ss-table">
          <caption className="sr-only">
            {`Fantasy points allowed per game by each defense to each position, ${scoringLabel} scoring, with the rank beside it where 1 allows the most.`}
          </caption>
          <thead>
            <tr className="text-ink-subtle">
              <th scope="col" aria-sort={ariaSort("team")} className="!py-0 !pr-0">
                <button
                  type="button"
                  onClick={() => choose("team")}
                  className="flex min-h-11 w-full items-center gap-1 pr-2 text-left uppercase hover:text-ink focus-visible:-outline-offset-2"
                >
                  Defense
                  <SortIcon column="team" sortKey={sortKey} descending={descending} />
                </button>
              </th>
              {MATCHUP_POSITIONS.map((position) => (
                <th key={position} scope="col" aria-sort={ariaSort(position)} className="!p-0 !pb-0">
                  <button
                    type="button"
                    onClick={() => choose(position)}
                    className="flex min-h-11 w-full items-center justify-end gap-1 px-2 uppercase [th:last-child>&]:pr-3 hover:text-ink focus-visible:-outline-offset-2"
                  >
                    {position}
                    <span className="sr-only">{`, ${positionNoun(position, "plural")}`}</span>
                    <SortIcon column={position} sortKey={sortKey} descending={descending} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={row.team}>
                <th scope="row" className="!py-2 !pr-2 font-normal">
                  <span className="flex items-center gap-2">
                    <NflTeamLogo team={row.team} size={22} />
                    {/* The nickname from sm up, the code on a phone. One is displayed, so one is read. */}
                    <span className="text-sm font-medium text-ink sm:hidden">
                      {row.team}
                      <span className="sr-only">{`, ${teamNickname(row.name)}`}</span>
                    </span>
                    <span className="hidden text-sm font-medium text-ink sm:inline">{teamNickname(row.name)}</span>
                  </span>
                </th>
                {MATCHUP_POSITIONS.map((position) => {
                  const cell = row.cells[position];
                  return (
                    <td key={position} className="!p-0 !text-right">
                      {cell ? (
                        <span className={`block h-full px-2 py-2 [td:last-child>&]:pr-3 ${tint(cell.rank, teams)}`}>
                          <span className="block font-mono text-sm tabular-nums">
                            {cell.perGame.toFixed(1)}
                          </span>
                          <span className="block font-mono text-xs tabular-nums">
                            <span className="sr-only">rank </span>#{cell.rank}
                          </span>
                        </span>
                      ) : (
                        <span className="block px-2 text-xs text-ink-subtle [td:last-child>&]:pr-3">n/a</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-subtle">
        Points allowed per game to the startable players at each position this season, {scoringLabel} scoring. Rank 1
        allows the most, which is the softest matchup; yellow is soft and red is tough. These are raw figures, not
        adjusted for the offenses a defense has faced, so a hard early schedule can make a good defense look generous.
      </p>
    </div>
  );
}
