"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { seatLabel } from "@/lib/mock-draft/announce-lines";
import type { RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomSession } from "@/lib/mock-draft/room-session";
import { roomTurn, teamNameOf, type RoomState } from "@/lib/mock-draft/room-store";
import type { RoomChange } from "@/lib/mock-draft/server/results";
import { rookiePickName } from "@/lib/mock-draft/stat-words";
import type { PoolEntry } from "@/lib/mock-draft/types";
import type { DraftTurn } from "../draft/reason-line";
import { shortPickNumber } from "../owner/fix-pick-dialog";
import { useRoomAnnouncer } from "../room-announcer";
import { useSame } from "../use-same";

/**
 * Whose pick the reader can make now, and sending it (design spec 5.4 and 12.2).
 * The request carries the pick number on screen, so a pick can never land on a
 * later one.
 */

/** What the owner chose to do by hand. */
export type Acting = { kind: "pick" | "change"; pickNo: number } | null;

export interface DraftSeatTurn {
  turn: DraftTurn;
  /** The pick a press would make or change. */
  pickNo: number | null;
  /** The banner over the list. Null when the reader picks for nobody else. */
  banner: { teamName: string; pickNo: number; changingLabel: string | null; automatic: boolean } | null;
}

const LATE = "Your time ran out before that pick arrived.";
const MOVED = "Another pick was just made. Nothing changed.";

/** The turn for the lists. Pure, so every case can be tested alone. */
export function draftSeatTurn(state: RoomState, acting: Acting): DraftSeatTurn {
  const { room, me, seats, picks } = state;
  const { teams } = room.settings;
  const now = roomTurn(state);
  const plain = (turn: DraftTurn): DraftSeatTurn => ({ turn, pickNo: now.pickNo, banner: null });
  if (room.status === "complete" || room.status === "closed") return plain({ kind: "finished" });

  if (acting?.kind === "change" && me.isOwner && room.status === "paused") {
    const pick = picks.find((p) => p.pickNo === acting.pickNo);
    if (pick) {
      const teamName = teamNameOf(seats, pick.seat);
      return {
        turn: { kind: "acting", teamName, automatic: false },
        pickNo: pick.pickNo,
        banner: { teamName, pickNo: pick.pickNo, changingLabel: shortPickNumber(pick.pickNo, teams), automatic: false },
      };
    }
  }

  const { seat, pickNo } = now;
  if (room.status === "live" && seat && pickNo !== null && seat.seat !== me.seat && me.isOwner) {
    // An empty team waits for the owner, so picking for it starts by itself.
    const automatic = !room.settings.cpuAutopick && seat.occupant === "computer";
    if (automatic || (acting?.kind === "pick" && acting.pickNo === pickNo)) {
      const teamName = teamNameOf(seats, seat.seat);
      return {
        turn: { kind: "acting", teamName, automatic },
        pickNo,
        banner: { teamName, pickNo, changingLabel: null, automatic },
      };
    }
  }
  if (me.seat === null) return plain({ kind: "watching" });
  if (room.status === "paused") return plain({ kind: "paused" });
  if (seat?.seat === me.seat) return plain({ kind: "mine" });
  return plain({ kind: "waiting", onClock: seat ? seatLabel(seats, seat.seat) : "Another team" });
}

function entryName(entry: PoolEntry | undefined): string {
  if (!entry) return "That player";
  return entry.kind === "player" ? entry.name : rookiePickName(entry);
}

export function useDraftTurn({
  api,
  session,
  state,
  entries,
  onPicked,
}: {
  api: RoomApi;
  session: RoomSession;
  state: RoomState;
  entries: ReadonlyMap<string, PoolEntry>;
  /** After a pick made or changed by hand for a team. */
  onPicked: (acting: NonNullable<Acting>) => void;
}) {
  const announcer = useRoomAnnouncer();
  const [acting, setActing] = useState<Acting>(null);
  const [draftingEntryId, setDrafting] = useState<string | null>(null);
  /** Shown while the room is at the pick it was refused for. */
  const [refused, setRefused] = useState<{ text: string; pickNo: number | null } | null>(null);
  const now = useSame(draftSeatTurn(state, acting));
  const { turn, pickNo } = now;

  // The pick was made, the draft went on or was paused: the choice is over.
  const over =
    acting !== null &&
    (acting.kind === "change"
      ? state.room.status !== "paused" || !state.picks.some((pick) => pick.pickNo === acting.pickNo)
      : state.room.status !== "live" || state.room.currentPickNo !== acting.pickNo);
  useEffect(() => {
    if (over) setActing(null);
  }, [over]);

  const latest = useRef({ acting, turn, pickNo, entries, onPicked });
  latest.current = { acting, turn, pickNo, entries, onPicked };
  const sending = useRef(false);

  /** False when the server refused, which is said here. Throws when it never answered. */
  const draft = useCallback(
    async (entryId: string): Promise<boolean> => {
      const at = latest.current;
      if (sending.current || at.pickNo === null) return false;
      const change = at.acting?.kind === "change";
      const path = change ? "/pick/change" : at.turn.kind === "acting" ? "/pick/for-team" : "/pick";
      sending.current = true;
      setRefused(null);
      setDrafting(entryId);
      const finish = () => {
        sending.current = false;
        setDrafting(null);
      };
      const done = () => {
        if (at.acting) {
          setActing(null);
          at.onPicked(at.acting);
        }
        finish();
        return true;
      };

      const answer = await api.post<RoomChange>(path, { pickNo: at.pickNo, entryId });
      if (answer.ok) {
        await session.caughtUp(answer.data);
        return done();
      }
      if (answer.code === "no_answer") {
        // It may have arrived all the same, so the room is asked before anything is said.
        await session.readNow();
        const made = session.getView().state?.picks.find((pick) => pick.pickNo === at.pickNo);
        if (made?.entryId === entryId) return done();
        finish();
        throw new Error("no answer");
      }
      session.noteRefusal(answer);
      const text =
        answer.code === "player_taken"
          ? `${entryName(at.entries.get(entryId))} was just taken. Pick someone else.`
          : answer.code === "pick_moved"
            ? at.turn.kind === "mine"
              ? LATE
              : MOVED
            : answer.message;
      setRefused({ text, pickNo: answer.room?.currentPickNo ?? at.pickNo });
      announcer.polite(text);
      finish();
      return false;
    },
    [api, session, announcer],
  );

  const refusal =
    refused && (refused.pickNo === state.room.currentPickNo || refused.pickNo === pickNo) ? refused.text : null;

  return { ...now, acting, setActing, draftingEntryId, refusal, draft };
}
