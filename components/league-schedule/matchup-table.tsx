"use client";

/**
 * The lineup comparison: both starting lineups, slot against slot.
 *
 * CLIENT, and deliberately so. Every player cell is a button that opens the
 * detail dialog, which means a handler crosses this boundary whatever happens.
 * The alternative was splitting the table into a server shell and a client cell,
 * which buys nothing: the table holds no data the server has to fetch and the
 * cells are most of the markup. It takes a built MatchupView and renders it.
 *
 * WHY A TABLE, AND WHY THE SLOT IS THE ROW HEADER
 *   The layout is making a comparison, one slot at a time, and a table is the
 *   only structure that lets a screen reader make the same comparison. With the
 *   slot in the middle column, a row reads as "QB, Josh Allen projected 22.4,
 *   Patrick Mahomes projected 21.8", which is the sentence the sighted layout
 *   is drawing. Two stacked lists would ask the reader to hold twelve names in
 *   their head to compare anything, which is not a comparison, it is a memory
 *   test.
 *
 * WHY EVERY DATA CELL NAMES ITS HEADERS
 *   scope="row" is not enough here, and the reason is easy to miss: the header
 *   assignment algorithm walks FORWARD from the header cell, so a th in column
 *   two is assigned to the away cell on its right and to nothing on its left.
 *   The home column would be headerless. That is survivable in the body, where
 *   each player cell carries a self-contained aria-label, and it is not
 *   survivable in the footer, where the home column's four figures would
 *   announce as "118.2, 121.4, 125.7, +7.3" with no way to tell Final from
 *   Projected from Best lineup from Difference. So the column headers and each
 *   middle cell carry ids and both data cells list them in `headers`, which
 *   says the association outright instead of leaving it to the column order.
 *   The colSpan group rows stay on scope="colgroup", which is the WAI pattern
 *   for a multi-level header and needs no ids.
 *
 * WHY THE TABLE SURVIVES A PHONE
 *   Three columns fit at 360px because the center column is fixed at 56px and
 *   each player cell is a two line stack: name on the first line, position,
 *   opponent and points on the second. The headshot drops from 32px to 24px and
 *   nothing else changes. No column is hidden, no data moves to a separate
 *   sheet, and the whole table sits in an overflow-x-auto container so an
 *   unusually long team name can never push the page sideways.
 *
 * WHY A NULL PROJECTION IS NEVER A ZERO
 *   "No projection" is what an IDP slot, a bye, and an unrecognized player all
 *   get. A 0.0 in that cell would read as a real forecast of nothing, would sum
 *   into a total, and would be believed. The totals in the footer say in words
 *   how many slots they leave out for the same reason.
 */

import { useCallback, useId, useState } from "react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { unpairedReason } from "@/lib/league-schedule/notices";
import { commissionerScoreNote } from "@/lib/matchup-score";
import type {
  MatchupSide,
  MatchupSlotEntry,
  MatchupView,
  SchedulePlayer,
  SlotGroup,
} from "@/lib/league-schedule/types";
import {
  SLOT_GROUP_LABEL,
  SLOT_GROUP_ORDER,
  shortSlotLabel,
} from "@/lib/league-schedule/slots";
import {
  CHIP,
  fmtPoints,
  listWords,
  opponentLabel,
  opponentWords,
} from "./format";
import { PlayerDetailDialog } from "./player-detail-dialog";

/**
 * The block labels, the block order and the short slot label all come from
 * lib/league-schedule/slots.ts.
 *
 * They used to be declared here, with a comment saying the duplication was
 * deliberate so this component depended on the type contract alone. That
 * argument did not survive a second consumer: the Lineups board grew its own
 * copy, the two drifted ("Quarterbacks" against "Quarterback" and so on down
 * the list), and two pages in the same section printed different headings for
 * the same slot group. The `Record<SlotGroup, string>` type still provides the
 * compile-time guarantee, from one place.
 */

type PairedRow = {
  key: string;
  home: MatchupSlotEntry;
  away: MatchupSlotEntry | null;
};

/**
 * Pair the two lineups slot by slot.
 *
 * Both sides come from the same league roster_positions, so index n on one side
 * is the same slot as index n on the other. Pairing on index rather than on the
 * slot token is what keeps RB1 opposite RB1 instead of collapsing both running
 * back slots onto one row. A side that comes back short (a roster Sleeper
 * answered oddly for) simply has null on those rows rather than shifting every
 * row below it.
 */
function pairSlots(home: MatchupSide, away: MatchupSide | null): PairedRow[] {
  return home.slots.map((entry, index) => ({
    key: `${entry.slot.token}-${entry.slot.order}-${index}`,
    home: entry,
    away: away ? (away.slots[index] ?? null) : null,
  }));
}

/**
 * The tint on the winning half of a row.
 *
 * Deliberately faint. Twelve rows of it down a table is a lot of surface, and
 * anything stronger turns the comparison into a striped block where the eye
 * lands on the color rather than on the numbers. It is a scanning aid and
 * nothing else: both figures are already in the row, both cells carry a full
 * accessible name, and the tint is applied to a `td` with no role of its own, so
 * nothing announces it and nothing is lost without it.
 */
const WINNING_HALF = "bg-wash";

/**
 * Which half of a paired row is ahead, or neither.
 *
 * Read off whichever number the row is DISPLAYING: real points once the week has
 * started, projections before it. A null on either side means there is no
 * comparison to make, and a tie is not a win, so both come back null and no
 * tint is drawn. Nothing here invents a zero to compare against.
 */
function slotLeader(
  row: PairedRow,
  showsResults: boolean,
): "home" | "away" | null {
  const value = (entry: MatchupSlotEntry | null): number | null => {
    const player = entry?.player;
    if (!player) return null;
    return showsResults ? player.actual : player.projected;
  };
  const home = value(row.home);
  const away = value(row.away);
  if (home === null || away === null) return null;
  if (home === away) return null;
  return home > away ? "home" : "away";
}

function groupRows(
  rows: PairedRow[],
): { group: SlotGroup; rows: PairedRow[] }[] {
  const buckets = new Map<SlotGroup, PairedRow[]>();
  for (const row of rows) {
    const list = buckets.get(row.home.slot.group) ?? [];
    list.push(row);
    buckets.set(row.home.slot.group, list);
  }
  return SLOT_GROUP_ORDER.filter((group) => buckets.has(group)).map(
    (group) => ({
      group,
      // Inside a block the league's own slot order decides, so RB1 stays above
      // RB2 in a league that lists them that way.
      rows: (buckets.get(group) ?? []).sort(
        (a, b) => a.home.slot.order - b.home.slot.order,
      ),
    }),
  );
}

/**
 * Filled slots with no published projection, counted per team.
 *
 * One figure for both sides would have to be the larger of the two, and it
 * would then be reported against the team that has fewer: a side missing two
 * projections would be told it is missing three. The two numbers are right
 * here, so the sentence names each team and its own count. Null when both
 * sides are complete, so the caller drops the row rather than printing a zero.
 */
function unprojectedFilledNote(
  home: MatchupSide,
  away: MatchupSide | null,
): string | null {
  const parts: string[] = [];
  for (const side of away === null ? [home] : [home, away]) {
    const count = side.unprojectedSlots;
    if (count <= 0) continue;
    parts.push(
      `${side.teamName} has ${count} filled ${count === 1 ? "slot" : "slots"} with no published projection`,
    );
  }
  if (parts.length === 0) return null;
  return `${listWords(parts)}. Slots with no projection are left out of the totals too.`;
}

export function MatchupTable({
  view,
  onOpenPlayer,
  opponentChopped = false,
  playoffs,
}: {
  view: MatchupView;
  /** The one lineup shown is alone because the other side was chopped. */
  opponentChopped?: boolean;
  /** A playoff week of a league with a bracket, where a team alone has a bye or is out. */
  playoffs: boolean;
  /**
   * Optional. Supply it to own the detail dialog in the parent (useful when a
   * page wants the dialog outside the scroll container). Left off, this
   * component opens its own PlayerDetailDialog, so a caller that just wants the
   * table working has nothing to wire up.
   */
  onOpenPlayer?: (player: SchedulePlayer) => void;
}) {
  const [openPlayer, setOpenPlayer] = useState<SchedulePlayer | null>(null);
  const handleOpen = (player: SchedulePlayer) => {
    if (onOpenPlayer) onOpenPlayer(player);
    else setOpenPlayer(player);
  };
  // Stable identity, so re-rendering this table cannot look to the dialog like
  // a different dialog and send focus back to the cell behind it mid-read.
  const closeDetail = useCallback(() => setOpenPlayer(null), []);

  // Prefix for the header ids, so two tables on one page cannot collide.
  const tableId = useId();
  const homeColId = `${tableId}-home`;
  const awayColId = `${tableId}-away`;

  const { home, away, isFinal, week } = view;
  // WHAT THE ROWS SHOW versus WHAT THE WEEK IS GRADED ON, and they are not the
  // same switch. Points go on the board from the first Thursday kickoff, so a
  // table still printing forecasts on a Sunday evening reads as a page that does
  // not know what day it is. The footer's Best lineup and Difference stay on
  // `isFinal` underneath, because grading a half-played week against partial
  // scores would tell a manager they benched forty points when three of their
  // starters have not kicked off yet.
  const showsResults = view.resultsVisible;
  // A WEEK IN PROGRESS IS THE AWKWARD ONE, and the footer is where it shows.
  // "Scored so far" is real; Best lineup and Difference underneath it are still
  // computed from projections, because `gradePoints` in matchup.ts waits for
  // `isFinal` on purpose. Left side by side with nothing said, a reader hears
  // "scored so far 88.2, best lineup 110.1, difference plus 21.9" in table
  // navigation and has every reason to read that last figure as points they have
  // already left on their bench today. It is a forecast of a gap, not a measured
  // one, so it is held back rather than dressed up, which is the same call
  // CLAUDE.md makes for the Lineups optimizer panel.
  const inProgress = showsResults && !isFinal;
  const awaiting = view.awaitingFinal === true;
  const rows = groupRows(pairSlots(home, away));
  const colCount = away ? 3 : 2;

  // Slots the league runs that League Pulse does not project: the defensive
  // slots while the IDP switch is off, and any token nobody projects. Counted
  // from the slot definitions rather than from the filled players, because an
  // empty slot is still a slot the totals cannot include.
  const unprojectableSlots = home.slots.filter(
    (entry) => !entry.slot.projectable,
  ).length;
  const unprojectedNote = unprojectedFilledNote(home, away);
  const setScoreNote = commissionerScoreNote(home, away);

  return (
    <>
      {away === null && !opponentChopped && (
        <p className="mb-3 text-sm leading-relaxed text-ink-muted">
          {home.teamName} has no opponent in week {week}.{" "}
          {unpairedReason(playoffs)}
        </p>
      )}

      <div className="ss-scroll overflow-x-auto">
        <table className="ss-table table-fixed">
          <caption className="sr-only">
            {away !== null
              ? `Week ${week} starting lineups, ${home.teamName} against ${away.teamName}.`
              : opponentChopped
                ? `Week ${week} starting lineup, ${home.teamName}.`
                : `Week ${week} starting lineup, ${home.teamName}, with no opponent this week.`}
          </caption>

          <thead className="text-ink-subtle">
            <tr>
              <th id={homeColId} scope="col" className="px-2 py-3 text-left">
                {home.teamName}
              </th>
              <th scope="col" className="w-14 px-1 py-3 text-center">
                Slot
              </th>
              {away !== null && (
                <th id={awayColId} scope="col" className="px-2 py-3 text-right">
                  {away.teamName}
                </th>
              )}
            </tr>
          </thead>

          {rows.map(({ group, rows: groupRowsList }) => (
            <tbody key={group}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={colCount}
                  className="px-2 py-2 text-left text-xs font-bold uppercase tracking-[0.16em] text-accent"
                >
                  {SLOT_GROUP_LABEL[group]}
                </th>
              </tr>
              {groupRowsList.map((row) => {
                const slotId = `${tableId}-${row.key}`;
                const lead = slotLeader(row, showsResults);
                return (
                  <tr key={row.key} className="align-top">
                    <td
                      headers={`${homeColId} ${slotId}`}
                      className={`px-1 py-2 sm:px-2 ${lead === "home" ? WINNING_HALF : ""}`}
                    >
                      <PlayerCell
                        entry={row.home}
                        showsResults={showsResults}
                        align="start"
                        onOpen={handleOpen}
                      />
                    </td>
                    <th
                      id={slotId}
                      scope="row"
                      className="w-14 px-1 py-2 text-center align-middle text-xs font-bold uppercase tracking-wide text-ink-muted"
                    >
                      {/* SF AT EVERY WIDTH. SUPERFLEX is nine characters in a
                          column sized for four, and the phone was not the only
                          place it overflowed: on a desktop it ran under the
                          projection beside it whenever a player's name pushed
                          the row wide. Nothing is lost by shortening it, because
                          the spelled-out description below is what a screen
                          reader hears either way. */}
                      {shortSlotLabel(row.home.slot.label)}
                      {/* "W/T" read aloud is noise, so the spelled-out form rides
                          along and the abbreviation stays for the eye. */}
                      <span className="sr-only">
                        , {row.home.slot.description}
                      </span>
                    </th>
                    {away !== null && (
                      <td
                        headers={`${awayColId} ${slotId}`}
                        className={`px-1 py-2 sm:px-2 ${lead === "away" ? WINNING_HALF : ""}`}
                      >
                        <PlayerCell
                          entry={row.away}
                          showsResults={showsResults}
                          align="end"
                          onOpen={handleOpen}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          ))}

          {/* THE TOTALS ARE THE ANSWER, so the footer is a box rather than four
              more rows. A tinted surface, a thick top rule, and a heavy divide
              above the two supporting figures: the headline total is what a
              reader came down here for, and Best lineup and Difference are the
              working behind it. They used to render at the same weight, which
              made the block read as four equally important numbers and left the
              eye to find the one that mattered. */}
          <tfoot>
            {showsResults && (
              <TotalRow
                // The label is the state, so a running score is never presented
                // as a result. `scoredTotal` is the league's own published figure
                // either way, so the number does not change meaning when the
                // word does.
                label={
                  isFinal ? "Final" : awaiting ? "Scored" : "Scored so far"
                }
                rowId={`${tableId}-final`}
                homeColId={homeColId}
                awayColId={awayColId}
                homeValue={home.scoredTotal}
                awayValue={away?.scoredTotal ?? null}
                hasAway={away !== null}
                emphasis
              />
            )}
            <TotalRow
              label="Projected"
              rowId={`${tableId}-projected`}
              homeColId={homeColId}
              awayColId={awayColId}
              homeValue={home.projectedTotal}
              awayValue={away?.projectedTotal ?? null}
              hasAway={away !== null}
              emphasis={!showsResults}
              // Once there are real points the projection is the footnote, not
              // the headline, so it drops to the supporting tier with the other
              // two.
              secondary={showsResults}
            />
            {!inProgress && (
              <TotalRow
                label="Best lineup"
                rowId={`${tableId}-optimal`}
                homeColId={homeColId}
                awayColId={awayColId}
                homeValue={home.optimalTotal}
                awayValue={away?.optimalTotal ?? null}
                hasAway={away !== null}
                secondary
              />
            )}
            {!inProgress && (
              <TotalRow
                label="Difference"
                rowId={`${tableId}-difference`}
                homeColId={homeColId}
                awayColId={awayColId}
                homeValue={home.pointsLeftOnBench}
                awayValue={away?.pointsLeftOnBench ?? null}
                hasAway={away !== null}
                signed
                secondary
              />
            )}
            {inProgress && (
              <tr>
                <td
                  colSpan={colCount}
                  className="px-2 py-2 text-xs leading-relaxed text-ink-muted"
                >
                  {awaiting
                    ? "Sleeper has not closed this week yet, so the final can still change. The best lineup and the difference are held back until it does."
                    : "This week is in progress, so the points above are live and a player whose game has not kicked off shows Not played yet. The best lineup and the difference are held back until the week settles: grading a half played Sunday would report points left on a bench by players who have not taken the field yet."}
                </td>
              </tr>
            )}
            {showsResults && setScoreNote !== null && (
              <tr>
                <td
                  colSpan={colCount}
                  className="px-2 py-2 text-xs leading-relaxed text-ink"
                >
                  {setScoreNote}
                </td>
              </tr>
            )}
            {view.hasUnprojectableSlots && unprojectableSlots > 0 && (
              <tr>
                <td
                  colSpan={colCount}
                  className="px-2 py-2 text-xs leading-relaxed text-ink-muted"
                >
                  Totals exclude {unprojectableSlots}{" "}
                  {unprojectableSlots === 1 ? "slot" : "slots"} League Pulse
                  does not project.
                </td>
              </tr>
            )}
            {unprojectedNote !== null && (
              <tr>
                <td
                  colSpan={colCount}
                  className="px-2 pb-2 text-xs leading-relaxed text-ink-muted"
                >
                  {unprojectedNote}
                </td>
              </tr>
            )}
          </tfoot>
        </table>
      </div>

      {/* Only mounted when this component owns the dialog. A parent that passed
          onOpenPlayer renders its own and this stays closed forever. */}
      {!onOpenPlayer && (
        <PlayerDetailDialog
          player={openPlayer}
          week={week}
          showsResults={showsResults}
          onClose={closeDetail}
        />
      )}
    </>
  );
}

/**
 * One side of one slot.
 *
 * The whole cell is the button, so the tap target is the row height rather than
 * the name, and min-h-11 holds the floor at 44px on the shortest possible cell.
 * The accessible name is built to stand alone, because a reader can arrive here
 * from a list of buttons with none of the surrounding table for context.
 */
function PlayerCell({
  entry,
  showsResults,
  align,
  onOpen,
}: {
  entry: MatchupSlotEntry | null;
  /** True once real points are on the board, so the cell leads with the score. */
  showsResults: boolean;
  align: "start" | "end";
  onOpen: (player: SchedulePlayer) => void;
}) {
  if (!entry) {
    return <span className="block text-xs text-ink-subtle">No slot</span>;
  }
  const player = entry.player;
  if (!player) {
    return (
      <span
        className={`block min-h-11 py-2 text-xs text-ink-subtle ${
          align === "end" ? "text-right" : ""
        }`}
      >
        Empty
      </span>
    );
  }

  const points = showsResults ? player.actual : player.projected;
  const opponent = opponentLabel(player.nflOpponent, player.nflIsHome, player.nflGame);

  return (
    <button
      type="button"
      onClick={() => onOpen(player)}
      aria-haspopup="dialog"
      aria-label={spokenPlayer(player, showsResults)}
      className={`flex min-h-11 w-full items-start gap-2 px-1 py-2 text-left transition-colors hover:bg-wash ${
        align === "end" ? "flex-row-reverse text-right" : ""
      }`}
    >
      {/* PORTRAIT ABOVE THE NAME ON A PHONE, beside it from sm up.
          At 360px the headshot, the name and the meta line were fighting over
          about 140px of cell, so the name truncated to two or three characters
          and the meta line wrapped to three rows. Stacking the portrait buys the
          full cell width back for the text, which is what lets the position,
          team and opponent sit on one line as one string. The away side stacks
          right-aligned and reverses at sm, so the portrait stays on the outside
          edge and the numbers stay on the inside one. */}
      <span
        className={`flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:gap-2 ${
          align === "end" ? "items-end sm:flex-row-reverse" : "items-start"
        }`}
      >
        {/* Two renders rather than one responsive element: the size is an inline
            width and height on the image, which a Tailwind class cannot
            override. Both are decorative, since the name is the text beside
            them. */}
        <span className="shrink-0 sm:hidden">
          <PlayerHeadshot sleeperId={player.sleeperId} name="" size={28} />
        </span>
        <span className="hidden shrink-0 sm:block">
          <PlayerHeadshot sleeperId={player.sleeperId} name="" size={32} />
        </span>

        <span aria-hidden="true" className="block min-w-0 max-w-full flex-1">
          <span className="block truncate text-xs font-semibold text-ink sm:text-sm">
            {player.name}
          </span>
          {/* One string, not three spans in a wrapping row. Position, team and
              opponent belong together and the parentheses around the opponent
              are what keep "WR, BUF (@ HOU)" readable as one fact. */}
          <span
            className={`mt-0.5 block text-xs text-ink-muted ${player.nflOpponent ? "truncate" : ""}`}
          >
            {player.position}
            {player.team ? `, ${player.team}` : ""} {opponent}
          </span>
          {showsResults && player.projected !== null && (
            <span className="mt-0.5 block truncate text-xs text-ink-subtle">
              {fmtPoints(player.projected)} proj
            </span>
          )}
          {player.injuryStatus && (
            <span className={`mt-1 ${CHIP} ss-tag-flare`}>
              {player.injuryStatus}
            </span>
          )}
        </span>
      </span>

      {/* THE SCORE, PUSHED TO THE INNER EDGE.
          This is the number the reader is actually comparing, so it is the
          largest thing in the cell and it sits as close to the slot label as the
          layout allows. That falls out of the flex direction for free: the home
          cell runs left to right and this is its last child, the away cell is
          row-reverse and this is still its last child, so on both sides the
          number lands against the middle column. Two names and two scores in a
          row now read as one comparison rather than four separate readings, and
          scrolling the table compares like against like down a single axis. */}
      <span
        aria-hidden="true"
        className={`shrink-0 self-center font-mono font-bold tabular-nums ${
          points === null
            ? "text-xs text-ink-subtle"
            : "text-lg text-ink sm:text-xl"
        }`}
      >
        {showsResults && player.scoreUnread
          ? "Score not available"
          : showsResults && player.notPlayedYet
          ? "Not played yet"
          : points === null
            ? // A played week with no number is missing a RESULT, not a forecast,
              // and "no projection" would send a reader looking for the wrong thing.
              showsResults
              ? "No score"
              : "No proj"
            : fmtPoints(points)}
      </span>
    </button>
  );
}

/**
 * The accessible name for a player cell.
 *
 * Position and team stay as the codes we hold; inventing "Buffalo Bills" from
 * "BUF" would mean shipping a mapping table nobody maintains. A week with points
 * on the board says what was scored first and the projection second, because
 * once a game has started the score is the fact and the projection is the
 * footnote.
 */
function spokenPlayer(player: SchedulePlayer, showsResults: boolean): string {
  const parts: string[] = [player.name, player.position];
  if (player.team) parts.push(player.team);
  parts.push(opponentWords(player.nflOpponent, player.nflIsHome, player.nflGame));

  if (showsResults) {
    parts.push(
      player.scoreUnread
        ? "score not available"
        : player.notPlayedYet
        ? "not played yet"
        : player.actual === null
          ? "no score recorded"
          : `scored ${fmtPoints(player.actual)} points`,
    );
    if (player.projected !== null) {
      parts.push(`projected ${fmtPoints(player.projected)}`);
    }
  } else {
    parts.push(
      player.projected === null
        ? "no projection published"
        : `projected ${fmtPoints(player.projected)} points`,
    );
  }

  if (player.injuryStatus) parts.push(player.injuryStatus);
  return `${parts.join(", ")}. Open details.`;
}

/**
 * One footer figure for both sides.
 *
 * The label sits in the middle column as the row header, matching the slot
 * column above it, so the footer reads with the same left, middle, right rhythm
 * as the body instead of restarting the table.
 *
 * Both figures name the label id and their own column id in `headers`. Without
 * it the home figure inherits nothing, and the four footer rows read to a
 * screen reader in table navigation as four bare numbers: the one place on this
 * page where a cell has no words of its own to fall back on.
 */
function TotalRow({
  label,
  rowId,
  homeColId,
  awayColId,
  homeValue,
  awayValue,
  hasAway,
  emphasis = false,
  signed = false,
}: {
  label: string;
  /** Id for this row's label cell, unique within the document. */
  rowId: string;
  homeColId: string;
  awayColId: string;
  homeValue: number | null;
  awayValue: number | null;
  hasAway: boolean;
  /** The headline total. Exactly one row in the footer gets this. */
  emphasis?: boolean;
  /**
   * A supporting figure. Quieter type, and the first one carries the rule that
   * separates the working from the headline above it.
   */
  secondary?: boolean;
  signed?: boolean;
}) {
  const figure = emphasis
    ? "text-xl font-extrabold text-ink sm:text-2xl"
    : "text-xs font-semibold text-ink-subtle";
  // The headline total sits on the wash; the supporting rows keep the plain
  // 1 px row rule from ss-table.
  const rowTone = emphasis ? "bg-wash" : "";

  const render = (value: number | null, align: "left" | "right") => (
    <td
      headers={`${align === "right" ? awayColId : homeColId} ${rowId}`}
      className={`px-2 ${emphasis ? "py-3" : "py-2"} font-mono tabular-nums ${
        align === "right" ? "text-right" : "text-left"
      } ${figure}`}
    >
      {value === null ? (
        <span className="font-sans text-xs font-normal text-ink-subtle">
          Not available
        </span>
      ) : (
        `${signed && value > 0 ? "+" : ""}${fmtPoints(value)}`
      )}
    </td>
  );

  return (
    <tr className={rowTone}>
      {render(homeValue, "left")}
      <th
        id={rowId}
        scope="row"
        className={`w-14 px-1 text-center font-bold uppercase tracking-wide ${
          emphasis ? "py-3 text-xs text-accent" : "py-2 text-xs text-ink-subtle"
        }`}
      >
        {label}
      </th>
      {hasAway && render(awayValue, "right")}
    </tr>
  );
}
