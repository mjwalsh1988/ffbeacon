"use client";

import { useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { GradeLetter } from "@/components/draft-grading/grade-letter";
import { buildTeamRoster, type TeamRoster } from "@/lib/mock-draft/roster";
import type { LineupSlots, PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { teamAges, teamWindow } from "@/lib/mock-draft/team-window";
import { FOCUS_RING, seatLabel, seatPlan } from "../board/board-helpers";
import { useKeptFocus } from "../board/use-kept-focus";
import { RosterPanel } from "../draft/roster-panel";
import { MemberNameButton } from "../member-name-button";
import { PlanTag } from "../plan-tag";
import { WindowMeter } from "../visuals/window-meter";
import { LineupRow } from "../visuals/lineup-row";

/** Every team's roster, the reader's first (design spec section 8). */

export interface TeamsViewProps {
  seats: readonly Seat[];
  lineup: LineupSlots;
  picks: readonly RoomPick[];
  /** The pool, for photos and injury flags. Empty when the room has none left. */
  entries: readonly PoolEntry[];
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  /** The h2, for focus after someone else changes the screen. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
  /** Given on results, where a player's name is a link when the slug is known. */
  playerHref?: (playerId: string) => string | null;
  /** Given on results: each graded team's letter, by seat number. */
  gradeLetters?: Readonly<Record<number, string>>;
}

/** The average age of the starters whose age is known, such as "25.4". Null with none. */
function starterAge(roster: TeamRoster, entries: ReadonlyMap<string, PoolEntry>): string | null {
  const ages = roster.starters.flatMap(({ player }) => {
    const entry = player && entries.get(player.entryId);
    return entry?.kind === "player" && entry.ageDecimal !== null ? [entry.ageDecimal] : [];
  });
  return ages.length === 0 ? null : (ages.reduce((sum, age) => sum + age, 0) / ages.length).toFixed(1);
}

/** Below md each team folds. */
const NARROW = "(max-width: 767px)";

function watchWidth(changed: () => void) {
  const query = window.matchMedia?.(NARROW);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

const isNarrow = () => window.matchMedia?.(NARROW).matches ?? false;

export function TeamsView({
  seats,
  lineup,
  picks,
  entries,
  mySeat,
  headingRef,
  playerHref,
  gradeLetters,
}: TeamsViewProps) {
  const id = useId();
  const narrow = useSyncExternalStore(watchWidth, isNarrow, () => false);
  const [show, setShow] = useState("all");
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(mySeat === null ? [] : [mySeat]));
  const containerRef = useRef<HTMLDivElement>(null);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? ownHeading;
  useKeptFocus(containerRef, heading);

  // The live room draws this again on every event, and most of them are not picks.
  const teams = useMemo(() => {
      // Empty once the pool is gone: a saved pick does not keep an age.
      const ages = teamAges(entries, picks, seats.length);
      const byId = new Map(entries.map((entry) => [entry.entryId, entry]));
      return new Map(
        seats.map(({ seat }) => {
          const mine = picks.filter((pick) => pick.seat === seat);
          const roster = buildTeamRoster(lineup, mine);
          return [seat, { count: mine.length, roster, age: starterAge(roster, byId), window: teamWindow(ages, seat) }] as const;
        }),
      );
    },
    [seats, lineup, picks, entries],
  );
  const ordered = [...seats].sort(
    (a, b) => Number(b.seat === mySeat) - Number(a.seat === mySeat) || a.seat - b.seat,
  );
  // "My team" with no team any more shows everyone again.
  const chosen = show === "mine" ? mySeat : show === "all" ? null : Number(show);
  const value = show === "mine" && mySeat === null ? "all" : show;
  const shown = chosen === null ? ordered : ordered.filter((seat) => seat.seat === chosen);

  const setSeatOpen = (seatNo: number, isOpen: boolean) =>
    setOpen((old) => {
      if (old.has(seatNo) === isOpen) return old;
      const next = new Set(old);
      if (isOpen) next.add(seatNo);
      else next.delete(seatNo);
      return next;
    });

  const choose = (next: string) => {
    setShow(next);
    // A team picked by itself is shown open.
    const seatNo = next === "mine" ? mySeat : next === "all" ? null : Number(next);
    if (seatNo !== null) setSeatOpen(seatNo, true);
  };

  // Outside a summary the heading is what focus comes back to (data-keep-home).
  const heading3 = (seat: Seat, titleId: string, home: boolean): ReactNode => (
    <h3
      id={titleId}
      tabIndex={home ? -1 : undefined}
      data-keep-home={home ? "" : undefined}
      // One box for every team, so the violet one lines up with the rest.
      className={`flex min-w-0 flex-1 items-center gap-3 border-b border-line p-2 ${FOCUS_RING} ${
        seat.seat === mySeat ? "ss-row-mine" : ""
      }`}
    >
      <span className="ss-display shrink-0 text-2xl text-accent">
        <span className="sr-only">Seat </span>
        {seat.seat}
      </span>{" "}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="ss-display min-w-0 break-words text-2xl text-ink">
            {seat.teamName ?? `Team ${seat.seat}`}
          </span>
          {seat.seat === mySeat && (
            <>
              {" "}
              <span className="text-sm font-bold leading-none">(You)</span>
            </>
          )}
        </span>
        <LineupRow
          starters={teams.get(seat.seat)!.roster.starters}
          className="mt-1.5"
        />
      </span>
      {gradeLetters?.[seat.seat] && (
        <span className="ss-display shrink-0 text-4xl text-ink">
          <span className="sr-only"> Grade </span>
          <GradeLetter letter={gradeLetters[seat.seat]} />
        </span>
      )}
    </h3>
  );

  const body = (seat: Seat): ReactNode => {
    // The meter has an age of its own, weighted by value. Two averages side by side would read as a mistake.
    const { count, roster, age, window: lean } = teams.get(seat.seat)!;
    const plan = seatPlan(seat);
    const filled = roster.starters.length - roster.openStarterCount;
    return (
      <>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {seat.occupant === "member" ? (
            <MemberNameButton
              memberKey={String(seat.seat)}
              name={seatLabel(seat, seat.seat)}
              badge={seat.badge}
            />
          ) : (
            // The tag already says "Computer mode".
            <span className="text-ink" aria-hidden={plan ? true : undefined}>
              Computer
            </span>
          )}
          {plan && <PlanTag plan={plan} />}
          {seat.autopick && <span className="ss-tag ss-tag-dashed">Autopick</span>}
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          {count === 0
            ? "No picks yet."
            : `${count} ${count === 1 ? "pick" : "picks"}. ${filled} of ${roster.starters.length} starters filled.${age === null || lean ? "" : ` Average starter age ${age}.`}`}
        </p>
        {lean && <WindowMeter window={lean} className="mt-3" />}
        <RosterPanel
          variant="team"
          lineup={lineup}
          picks={picks}
          seat={seat.seat}
          teams={seats.length}
          entries={entries}
          playerHref={playerHref}
        />
      </>
    );
  };

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2
        id={`${id}-title`}
        ref={heading}
        tabIndex={-1}
        className="ss-display text-[32px] text-ink sm:text-[40px]"
      >
        Teams
      </h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`${id}-show`} className="ss-field-label">
            Show
          </label>
          <select
            id={`${id}-show`}
            className="ss-field min-h-11"
            value={value}
            onChange={(event) => choose(event.target.value)}
          >
            <option value="all">All teams</option>
            {mySeat !== null && <option value="mine">My team</option>}
            {[...seats]
              .sort((a, b) => a.seat - b.seat)
              .map((seat) => (
                <option key={seat.seat} value={String(seat.seat)}>
                  {seat.teamName ?? `Team ${seat.seat}`}
                </option>
              ))}
          </select>
        </div>
        {narrow && (
          <>
            <button
              type="button"
              className="ss-btn ss-btn-outline ss-btn-sm"
              onClick={() => setOpen(new Set(seats.map((seat) => seat.seat)))}
            >
              Open all teams
            </button>
            <button
              type="button"
              className="ss-btn ss-btn-outline ss-btn-sm"
              onClick={() => setOpen(new Set())}
            >
              Close all teams
            </button>
          </>
        )}
      </div>
      <div ref={containerRef} className="mt-6 grid gap-x-8 gap-y-10 md:grid-cols-2 xl:grid-cols-3 room-max:!grid-cols-[repeat(auto-fill,minmax(380px,1fr))]">
        {shown.map((seat) => {
          const titleId = `${id}-team-${seat.seat}`;
          return (
            <section
              key={seat.seat}
              aria-labelledby={titleId}
              data-keep-group={seat.seat}
              className="min-w-0"
            >
              {narrow ? (
                <details
                  open={open.has(seat.seat)}
                  onToggle={(event) => setSeatOpen(seat.seat, event.currentTarget.open)}
                >
                  <summary data-keep-home="" className="flex min-h-11 cursor-pointer items-center gap-2">
                    <span aria-hidden="true">{open.has(seat.seat) ? "-" : "+"}</span>
                    {heading3(seat, titleId, false)}
                  </summary>
                  {body(seat)}
                </details>
              ) : (
                <>
                  <div className="flex">{heading3(seat, titleId, true)}</div>
                  {body(seat)}
                </>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
