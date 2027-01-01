"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { spotFor } from "@/lib/mock-draft/lineup-spot";
import { rookiePickName } from "@/lib/mock-draft/stat-words";
import type { LineupSlots, RoomPick } from "@/lib/mock-draft/types";
import { useRoomAnnouncer } from "../room-announcer";
import { DraftConfirm } from "./draft-confirm";
import { STILL_SENDING, canDraft, turnText, type DraftTurn } from "./reason-line";

/**
 * Drafting from a list: the confirm step, sending the pick, what is said when it
 * cannot go through, and where focus goes after. The Draft view and the tray
 * share it.
 */

export function nameOf(row: PoolViewRow): string {
  return row.entry.kind === "player" ? row.entry.name : rookiePickName(row.entry);
}

/** The confirm step, and the pick it was opened for. */
interface Pending {
  row: PoolViewRow;
  pickNo: number | null;
  turn: DraftTurn["kind"];
  /** The latest pick's seq when the step opened. */
  seq: number;
}

const DID_NOT_GO = "That pick did not go through. Try again.";

function latestPick(picks: readonly RoomPick[]) {
  return picks.reduce<RoomPick | null>(
    (latest, pick) => (latest && latest.seq > pick.seq ? latest : pick),
    null,
  );
}

export function useDraftStep(input: {
  /** Every remaining row, unfiltered (useAvailableList's rows). */
  rows: readonly PoolViewRow[];
  picks: readonly RoomPick[];
  lineup: LineupSlots;
  mySeat: number | null;
  turn: DraftTurn;
  pickNo: number | null;
  draftingEntryId: string | null;
  /** The server's refusal of a pick, in words. */
  refusal: string | null;
  askBeforeDraft: boolean;
  onDraft: (entryId: string) => void | boolean | Promise<boolean | void>;
  /** Where focus goes when the pressed button is gone or the pick is made. */
  focusHome: () => void;
}): {
  draft: (row: PoolViewRow) => void;
  /** For the row focus keepers: the reader's own doing is left alone. */
  isOwnRemoval: (id: string) => boolean;
  refusal: string | null;
  confirmStep: ReactNode;
} {
  const { rows, turn, pickNo, mySeat, draftingEntryId, picks } = input;
  const announcer = useRoomAnnouncer();
  /** The row the reader is drafting. Its removal is their own doing. */
  const own = useRef<{ key: string; entryId: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [refused, setRefused] = useState<{ text: string; pickNo: number | null } | null>(null);
  /** A pick that succeeded, and a count of the times focus may have been lost. */
  const [picked, setPicked] = useState<{ key: string; entryId: string } | null>(null);
  const [lost, setLost] = useState(0);

  // Read by callbacks that fire after the render that made them.
  const now = { pending, turn, pickNo, rows, draftingEntryId };
  const latest = useRef(now);
  latest.current = now;
  // A new function each render must not run the effects again.
  const focusHome = useRef(input.focusHome);
  focusHome.current = input.focusHome;

  const refuse = (text: string) => setRefused({ text, pickNo: latest.current.pickNo });

  const send = async (row: PoolViewRow) => {
    const mine = { key: row.key, entryId: row.entry.entryId };
    own.current = mine;
    let done: boolean | void = false;
    try {
      done = await input.onDraft(row.entry.entryId);
    } catch {
      // The shell had no answer to speak, so it is said here.
      refuse(DID_NOT_GO);
    }
    if (done !== false) return setPicked(mine);
    own.current = null;
    setLost((n) => n + 1);
  };

  const draft = (row: PoolViewRow) => {
    if (!canDraft(turn)) return;
    if (draftingEntryId !== null) return announcer.polite(STILL_SENDING);
    setRefused(null);
    const confirm = turn.kind === "acting" ? !turn.automatic : input.askBeforeDraft;
    if (!confirm) return void send(row);
    const seq = latestPick(picks)?.seq ?? 0;
    setPending({ row, pickNo, turn: turn.kind, seq });
  };

  // The turn can end, the pick can change, or the player can go, while the
  // confirm step is open.
  const gone = pending !== null && !rows.some((row) => row.key === pending.row.key);
  const late = pending !== null && !canDraft(turn);
  const stale = pending !== null && (pending.pickNo !== pickNo || pending.turn !== turn.kind);
  const closing = gone || late || stale;
  useEffect(() => {
    if (!pending || !closing) return;
    setPending(null);
    setLost((n) => n + 1);
    const last = latestPick(picks);
    const pickedForMe = last !== null && last.seq > pending.seq && last.seat === mySeat;
    // The room already speaks these.
    if (pickedForMe || turn.kind === "watching" || turn.kind === "finished") return;
    if (late) refuse(turnText(turn));
    else if (gone) refuse(`${nameOf(pending.row)} was just taken. Pick someone else.`);
    else refuse(DID_NOT_GO);
  }, [pending, closing, gone, late, turn, picks, mySeat]);

  // Runs after the dialog has gone, so the line goes to the room's own outlet.
  useEffect(() => {
    if (refused) announcer.polite(refused.text);
  }, [refused, announcer]);

  // The button that was pressed may have gone with its row.
  useEffect(() => {
    if (lost === 0 || document.activeElement !== document.body) return;
    focusHome.current();
  }, [lost]);

  // The drafted row can go before the server has answered, and focus with it. Before paint,
  // so focus is never left on the page body.
  useLayoutEffect(() => {
    const mine = own.current;
    if (!mine || rows.some((row) => row.key === mine.key) || document.activeElement !== document.body) return;
    focusHome.current();
  }, [rows]);

  // Move on only if the reader has not gone elsewhere while the pick was sent.
  useEffect(() => {
    if (!picked) return;
    const at = document.activeElement;
    const row = at?.getAttribute("data-row-id");
    if (at === document.body || row === picked.key || row === picked.entryId) {
      focusHome.current();
    }
    own.current = null;
  }, [picked]);

  const isOwnRemoval = (id: string) => {
    const held = latest.current.pending?.row;
    return (
      id === own.current?.key ||
      id === own.current?.entryId ||
      id === held?.key ||
      id === held?.entry.entryId
    );
  };

  const refusal =
    input.refusal ??
    (refused && refused.pickNo === pickNo && refused.text !== turnText(turn)
      ? refused.text
      : null);

  const confirmStep =
    pending && !closing ? (
      <DraftConfirm
        entry={pending.row.entry}
        pickNo={pickNo}
        giveTo={turn.kind === "acting" ? turn.teamName : undefined}
        spot={
          turn.kind === "mine"
            ? spotFor(
                input.lineup,
                picks.filter((pick) => pick.seat === mySeat),
                pending.row.entry,
              )
            : null
        }
        onCancel={() => setPending(null)}
        onConfirm={() => {
          // The dialog calls this after its exit, when the step may be over.
          const at = latest.current;
          const held = at.pending;
          setPending(null);
          if (
            held?.row.key !== pending.row.key ||
            !canDraft(at.turn) ||
            held.turn !== at.turn.kind ||
            held.pickNo !== at.pickNo ||
            !at.rows.some((row) => row.key === held.row.key)
          ) {
            return;
          }
          if (at.draftingEntryId !== null) return announcer.polite(STILL_SENDING);
          void send(held.row);
        }}
      />
    ) : null;

  return { draft, isOwnRemoval, refusal, confirmStep };
}
