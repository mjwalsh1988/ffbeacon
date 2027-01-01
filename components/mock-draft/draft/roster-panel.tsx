"use client";

import { useRef, type ReactNode, type RefObject } from "react";
import { buildTeamRoster } from "@/lib/mock-draft/roster";
import type { LineupSlots, PlayerEntry, PoolEntry, RoomPick } from "@/lib/mock-draft/types";
import type { SlotLabel } from "@/lib/on-the-clock/recommend";
import { FOCUS_RING, playersById, rookieNumbers } from "../board/board-helpers";
import { useKeptFocus } from "../board/use-kept-focus";
import { InjuryFlag } from "../injury-flag";
import { EntryPhoto, EntryTag, NflLine, OpenHole, PlayerNameButton } from "../player-parts";
import type { TeamWindow } from "@/lib/mock-draft/team-window";
import { WindowMeter } from "../visuals/window-meter";
import { LineupCells } from "../visuals/lineup-row";

/**
 * A team's roster by starting spot, then bench, then rookie picks (design spec
 * 6.6 and 8). "rail" is the member's own "Your lineup" block. "team" sits under
 * a team's h3 in the Teams view.
 */

export interface RosterPanelProps {
  variant: "rail" | "team";
  lineup: LineupSlots;
  /** Every pick in the room: rookie pick numbers depend on all of them. */
  picks: readonly RoomPick[];
  /** The seat whose roster this is. */
  seat: number;
  /** The team count. */
  teams: number;
  /** The pool, for photos and injury flags. Empty when the room has none left. */
  entries: readonly PoolEntry[];
  /** Given on results, where a player's name is a link when the slug is known. */
  playerHref?: (playerId: string) => string | null;
  /** The heading of the sheet around a rail, which then draws none of its own. */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  /** Win now or later, for a rail. Null until the team has a few players. */
  window?: TeamWindow | null;
}

/** What is seen, and what is read when the letters would not say it. */
const SLOTS: Record<SlotLabel, readonly [string, string?]> = {
  QB: ["QB"],
  RB: ["RB"],
  WR: ["WR"],
  TE: ["TE"],
  FLEX: ["FLEX", "flex"],
  SUPER_FLEX: ["SF", "superflex"],
  K: ["K"],
  DEF: ["DEF"],
};

function slotLabel(slot: SlotLabel) {
  const [seen, read] = SLOTS[slot];
  if (!read) return <span className="ss-label w-12 shrink-0">{seen}</span>;
  return (
    <span className="ss-label w-12 shrink-0">
      <span aria-hidden="true">{seen}</span>
      <span className="sr-only">{read}</span>
    </span>
  );
}

const ROW = `flex min-h-11 flex-wrap items-center gap-2.5 border-b border-line-soft py-1.5 ${FOCUS_RING}`;

export function RosterPanel({
  variant,
  lineup,
  picks,
  seat,
  teams,
  entries,
  playerHref,
  titleRef,
  window = null,
}: RosterPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const headingRef = titleRef ?? ownHeading;
  const roster = buildTeamRoster(
    lineup,
    picks.filter((pick) => pick.seat === seat),
  );
  const players = playersById(entries);
  const rookies = rookieNumbers(picks, teams);
  const filled = roster.starters.length - roster.openStarterCount;
  const rail = variant === "rail";
  // Only the rail keeps its own focus. The Teams view does it for every team.
  const noRef = useRef<HTMLDivElement>(null);
  useKeptFocus(rail ? containerRef : noRef, headingRef);

  const playerRow = (pick: RoomPick & { kind: "player" }, lead: ReactNode, tag = false) => {
    const player: PlayerEntry | undefined = players.get(pick.entryId);
    return (
      <li key={pick.pickNo} data-keep={pick.pickNo} tabIndex={-1} className={ROW}>
        {lead}
        <EntryPhoto entry={player ?? pick} size={28} />
        {/* Keyed by the entry, so a button is never reused for a different player. */}
        <PlayerNameButton
          key={pick.entryId}
          entry={pick}
          href={playerHref?.(pick.playerId) ?? undefined}
        />
        {/* A flex starter's slot does not say the position. */}
        {tag && <EntryTag entry={pick} />}
        <NflLine code={pick.nflTeam} position={pick.position} />
        <InjuryFlag key={`flag-${pick.entryId}`} name={pick.name} injury={player?.injury} />
      </li>
    );
  };

  const SubHeading = titleRef ? "h3" : "h4";
  const sub = "ss-display mt-4 border-b border-line pb-1 text-xl text-ink";

  return (
    <div ref={containerRef}>
      {rail ? (
        <>
          {!titleRef && (
            <h3 ref={headingRef} tabIndex={-1} className="ss-display border-b border-line pb-2 text-2xl text-ink">
              Your lineup
            </h3>
          )}
          <p className="mt-1 text-sm text-ink-muted">
            {`${filled} of ${roster.starters.length} starters filled`}
          </p>
          <div className="relative mt-2">
            <LineupCells starters={roster.starters} />
            {roster.openStarterCount === 0 && (
              <span
                aria-hidden="true"
                className="md-stamp-in ss-stamp ss-stamp-r ss-stamp-sm mt-2 border-lamp bg-lamp text-on-lamp"
              >
                Lineup set
              </span>
            )}
          </div>
          {window && <WindowMeter window={window} className="mt-4" />}
        </>
      ) : (
        <h4 className={sub}>Starters</h4>
      )}
      <ul role="list">
        {roster.starters.map((spot, index) =>
          spot.player ? (
            playerRow(
              spot.player,
              slotLabel(spot.slot),
              spot.slot === "FLEX" || spot.slot === "SUPER_FLEX",
            )
          ) : (
            <li key={`open-${index}`} className={ROW}>
              {slotLabel(spot.slot)}
              <OpenHole size={28} />
              <span className="text-ink-subtle">Open</span>
            </li>
          ),
        )}
      </ul>
      {roster.bench.length > 0 && (
        <>
          <SubHeading className={sub}>Bench</SubHeading>
          <ul role="list">
            {roster.bench.map((pick) =>
              playerRow(
                pick,
                <span className="w-12 shrink-0">
                  <EntryTag entry={pick} />
                </span>,
              ),
            )}
          </ul>
        </>
      )}
      {roster.rookiePicks.length > 0 && (
        <>
          <SubHeading className={sub}>Rookie picks</SubHeading>
          <ul role="list">
            {roster.rookiePicks.map((pick) => (
              <li key={pick.pickNo} data-keep={pick.pickNo} tabIndex={-1} className={ROW}>
                <EntryPhoto entry={pick} size={28} number={rookies.get(pick.pickNo)} />
                <PlayerNameButton entry={pick} number={rookies.get(pick.pickNo)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
