"use client";

import { useId } from "react";
import { withShortPick } from "@/lib/mock-draft/draft-card";
import type { StoredAward, StoredSteal } from "@/lib/mock-draft/draft-results";
import { compareSteals, STEAL_ORDER_WORDS, STEAL_RULE_WORDS } from "@/lib/mock-draft/pick-value";
import type { PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { playersById, shortPickNumber } from "../board/board-helpers";
import { useEachFirstView, wipeIn } from "../visuals/use-first-view";
import { BestSteal } from "./best-steal";
import { seatName } from "./seat-name";
import { StealRow } from "./steal-row";

/**
 * The room's awards and its five best steals, the first one large (design spec 3, P9). An
 * award shared by more than one team is one plate that names them all.
 */

export interface AwardsPanelProps {
  code: string;
  /** Null when they could not be worked out. */
  awards: readonly StoredAward[] | null;
  /** The best first. Null only when the results could not be loaded. */
  steals: readonly StoredSteal[] | null;
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  entries: readonly PoolEntry[];
  mySeat: number | null;
  playerHref: (playerId: string) => string | null;
}

const STEALS_SHOWN = 5;

interface Plate {
  award: StoredAward;
  seats: number[];
}

function toPlates(awards: readonly StoredAward[], mySeat: number | null): Plate[] {
  const plates = new Map<string, Plate>();
  for (const award of awards) {
    const plate = plates.get(award.id);
    if (plate) plate.seats.push(award.seat);
    else plates.set(award.id, { award, seats: [award.seat] });
  }
  const isMine = (plate: Plate) => mySeat !== null && plate.seats.includes(mySeat);
  return [...plates.values()].sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
}

export function AwardsPanel({ code, awards, steals, seats, picks, entries, mySeat, playerHref }: AwardsPanelProps) {
  const id = useId();
  const plates = toPlates(awards ?? [], mySeat);
  const list = useEachFirstView<HTMLUListElement>(`md-awards:${code}`, wipeIn);
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const byPickNo = new Map(picks.map((pick) => [pick.pickNo, pick]));
  const players = playersById(entries);
  const team = (seatNo: number) => `${seatName(bySeat.get(seatNo), seatNo)}${seatNo === mySeat ? " (You)" : ""}`;
  const best = [...(steals ?? [])].sort(compareSteals).slice(0, STEALS_SHOWN);
  const most = Math.max(1, ...best.map((steal) => steal.place));

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Awards and steals
      </h2>
      {steals === null ? (
        <p className="mt-3 text-ink-muted">Awards and steals could not be loaded. Refresh the page to try again.</p>
      ) : (
        <>
          {plates.length === 0 ? (
            <p className="mt-3 text-ink-muted">
              {awards ? "No team won an award in this draft." : "Awards were not worked out for this draft."}
            </p>
          ) : (
            <ul ref={list} role="list" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {plates.map(({ award, seats: winners }) => {
                const mine = mySeat !== null && winners.includes(mySeat);
                const metric = withShortPick(award.metric, seats.length);
                return (
                  <li
                    key={award.id}
                    className={`flex min-w-0 flex-col border p-4 ${
                      mine ? "border-lamp bg-lamp text-on-lamp" : "border-line text-ink"
                    }`}
                  >
                    <p className="ss-label">{award.category}</p>
                    <h3 className="ss-display mt-1 text-[28px]">{award.title}</h3>
                    <p className="mt-3 break-words font-bold">{winners.map(team).join("; ")}</p>
                    {metric && <p className="mt-1 text-sm">{metric}</p>}
                  </li>
                );
              })}
            </ul>
          )}
          <h3 className="ss-display mt-8 text-2xl text-ink">Steals of the draft</h3>
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">{STEAL_RULE_WORDS}</p>
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">{STEAL_ORDER_WORDS}</p>
          {best.length === 0 ? (
            <p className="mt-3 text-ink">Nobody fell far enough to be called a steal.</p>
          ) : (
            <ol role="list" className="mt-4">
              {best.map((steal, index) => {
                const pick = byPickNo.get(steal.pickNo);
                const Steal = index === 0 ? BestSteal : StealRow;
                return (
                  <Steal
                    key={steal.pickNo}
                    steal={steal}
                    player={pick && (players.get(pick.entryId) ?? pick)}
                    pick={shortPickNumber(steal.pickNo, seats.length)}
                    team={team(steal.seat)}
                    mine={steal.seat === mySeat}
                    href={playerHref(steal.playerId) ?? undefined}
                    most={most}
                  />
                );
              })}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
