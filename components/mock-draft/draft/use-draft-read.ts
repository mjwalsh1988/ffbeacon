"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { goneRead, nameList, queueAtRisk, supplyRead, takenFromQueue, takenLately, takenLine, type ReadRoom } from "@/lib/mock-draft/draft-read";
import { rankedPool, type GoneLevel, type NextTurn } from "@/lib/mock-draft/gone-before";
import { teamNameOf } from "@/lib/mock-draft/room-store";
import type { PositionSupply } from "@/lib/mock-draft/starter-need";
import type { PlayerEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { useToast } from "@/components/toast";
import { useSame } from "../use-same";

/**
 * What the Draft view and the tray show of who is likely gone, which positions run thin and
 * the reader's queue (design spec 3, 3A). Worked out again when a pick lands or the queue
 * changes, and never on a clock tick.
 */

export interface TakenTarget {
  entryId: string;
  name: string;
  position: string;
  /** "Taken by Team 4 at 2.07" */
  line: string;
}

export interface DraftRead {
  /** The turn the marks are about. Null with no team or no pick left. */
  turn: NextTurn | null;
  marks: ReadonlyMap<string, GoneLevel>;
  supply: readonly PositionSupply[];
  /** Queued players likely gone before that turn, in queue order. */
  atRisk: readonly PlayerEntry[];
  /** Queued players other teams took in the last round of picks, newest first. */
  taken: readonly TakenTarget[];
}

export const NO_READ: DraftRead = { turn: null, marks: new Map(), supply: [], atRisk: [], taken: [] };

const TOAST_ID = "queue-taken";

export function useDraftRead({
  entries,
  picks,
  teams,
  rounds,
  draftOrder,
  lineup,
  isSuperflex,
  mySeat,
  queue,
  seats,
  currentPickNo,
  running,
}: Omit<ReadRoom, "ranked"> & {
  mySeat: number | null;
  queue: readonly string[];
  seats: readonly Seat[];
  /** The pick on the clock. */
  currentPickNo: number | null;
  running: boolean;
}): DraftRead {
  const ranked = useMemo(() => rankedPool(entries, teams), [entries, teams]);
  const room = useMemo(
    () => (running && entries.length > 0 ? { entries, ranked, picks, teams, rounds, draftOrder, lineup, isSuperflex } : null),
    [running, entries, ranked, picks, teams, rounds, draftOrder, lineup, isSuperflex],
  );
  const supply = useMemo(() => (room ? supplyRead(room) : NO_READ.supply), [room]);
  const gone = useMemo(() => (room && mySeat !== null ? goneRead(room, mySeat) : NO_READ), [room, mySeat]);
  const atRisk = useMemo(() => queueAtRisk(entries, queue, gone.marks), [entries, queue, gone.marks]);

  // The saved queue drops a drafted player, so who was in it is kept here.
  const [wanted, setWanted] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const lost = takenFromQueue(picks, new Set(queue), mySeat);
    setWanted((old) => {
      // One whose pick was undone is forgotten, or he could come back here after he has
      // left the queue.
      const next = new Set([...takenFromQueue(picks, old, mySeat), ...lost].map((pick) => pick.entryId));
      return next.size === old.size && [...next].every((id) => old.has(id)) ? old : next;
    });
  }, [picks, queue, mySeat]);
  // A read of the room brings new seats, which change nothing here but a team's name.
  const taken = useSame(useMemo(
    () =>
      takenFromQueue(picks, wanted, mySeat)
        .filter((pick) => takenLately(pick.pickNo, currentPickNo, teams))
        .sort((a, b) => b.pickNo - a.pickNo)
        .map((pick) => ({
          entryId: pick.entryId,
          name: pick.name,
          position: pick.position,
          line: takenLine(teamNameOf(seats, pick.seat), pick.pickNo, teams),
        })),
    [picks, wanted, mySeat, currentPickNo, teams, seats],
  ));

  useTakenToast(picks, queue, mySeat, seats, running);
  return useMemo(
    () => ({ turn: gone.turn, marks: gone.marks, supply, atRisk, taken }),
    [gone, supply, atRisk, taken],
  );
}

/** One toast for the queued players just taken. The room speaks the pick, so this does not. */
function useTakenToast(
  picks: readonly RoomPick[],
  queue: readonly string[],
  mySeat: number | null,
  seats: readonly Seat[],
  running: boolean,
) {
  const toast = useToast();
  const before = useRef(picks);
  useEffect(() => {
    const known = new Set(before.current.map((pick) => pick.seq));
    before.current = picks;
    if (!running) return;
    const lost = takenFromQueue(picks.filter((pick) => !known.has(pick.seq)), new Set(queue), mySeat);
    if (lost.length === 0) return;
    toast.show({
      id: TOAST_ID,
      from: "queue",
      news: true,
      title:
        lost.length === 1
          ? `${teamNameOf(seats, lost[0].seat)} drafted ${lost[0].name}`
          : `${lost.length} players in your queue were taken`,
      body: lost.length === 1 ? "This player was in your queue." : nameList(lost.map((pick) => pick.name), 3),
    });
    // Only a new pick shows one, not a change to the queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks]);
}
