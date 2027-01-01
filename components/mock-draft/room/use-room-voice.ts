"use client";

import { useMemo, useRef, type RefObject } from "react";
import {
  chatLinesForSnapshot,
  linesForEvent,
  linesForSnapshot,
  pickedName,
  type AnnounceReads,
  type AnnounceRoom,
  type SpokenLine,
} from "@/lib/mock-draft/announce-lines";
import { DEFAULT_ANNOUNCE_SETTINGS, type AnnounceSettings } from "@/lib/mock-draft/announce-settings";
import type { SessionHandlers } from "@/lib/mock-draft/room-session";
import { announceRoom, canReadChat, latestPick, msLeftNow, type RoomState } from "@/lib/mock-draft/room-store";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * Turns what the session tells into spoken lines, and remembers what the screens
 * ask about them: which picks were read out, and why autopick or a pause came.
 */

/** What the lines depend on beside the room. The shell keeps it current. */
export interface VoiceFacts {
  settings: AnnounceSettings;
  chatViewOpen: boolean;
  myKey: string | null;
  ownMessageIds: ReadonlySet<string>;
  serverOffsetMs: number;
  /** Each player's place by ADP. Left out or null, a steal is not spoken of. */
  adp?: ReadonlyMap<string, number> | null;
  /** The pool and the reader's queue, for what is said of them. */
  reads?: AnnounceReads | null;
}

export interface RoomVoice extends SessionHandlers {
  facts: RefObject<VoiceFacts>;
  /** True when a spoken line named the latest pick of this entry. */
  pickWasRead(entryId: string): boolean;
  /** Autopick came on by itself while the reader was here. */
  autopickBySelf: RefObject<boolean>;
  /** The room paused itself because nobody was here. */
  pausedBySelf: RefObject<boolean>;
}

export function useRoomVoice(): RoomVoice {
  const announcer = useRoomAnnouncer();
  const facts = useRef<VoiceFacts>({
    settings: DEFAULT_ANNOUNCE_SETTINGS,
    chatViewOpen: false,
    myKey: null,
    ownMessageIds: new Set(),
    serverOffsetMs: 0,
  });
  const autopickBySelf = useRef(false);
  const pausedBySelf = useRef(false);
  /** The seq of every pick a line named. */
  const readSeqs = useRef(new Set<number>());
  const held = useRef<RoomState | null>(null);

  return useMemo((): RoomVoice => {
    const roomOf = (state: RoomState): AnnounceRoom =>
      announceRoom(state, {
        ...facts.current,
        mutedKeys: new Set(state.me.mutedKeys),
        msLeft: msLeftNow(state, facts.current.serverOffsetMs),
      });

    const say = (before: RoomState | null, after: RoomState, lines: SpokenLine[]) => {
      held.current = after;
      const known = new Set(before?.picks.map((pick) => pick.seq));
      for (const pick of after.picks) {
        if (known.has(pick.seq)) continue;
        const name = pickedName(pick, after.picks, after.room.settings.teams);
        if (lines.some((line) => line.pick?.pickNo === pick.pickNo || line.text.includes(name))) {
          readSeqs.current.add(pick.seq);
        }
      }
      if (lines.length > 0) announcer.say(lines);
    };

    return {
      facts,
      autopickBySelf,
      pausedBySelf,
      pickWasRead(entryId) {
        const pick = latestPick((held.current?.picks ?? []).filter((x) => x.entryId === entryId));
        return pick !== null && readSeqs.current.has(pick.seq);
      },
      onEvent(event, before, after) {
        if (event.event === "seat" && event.payload.seat === before.me.seat) {
          autopickBySelf.current = event.payload.action === "auto" && event.payload.autopick;
        }
        if (event.event === "state") {
          const { status, automatic } = event.payload;
          if (status !== before.room.status) pausedBySelf.current = status === "paused" && automatic;
        }
        if (event.event === "chat_removed") {
          const { messageId } = event.payload;
          announcer.dropChat((item) => item.messageId === messageId);
        }
        say(
          before,
          after,
          linesForEvent(event, {
            ...roomOf(after),
            // A seat event is about the team the reader had when it happened.
            mySeat: event.event === "seat" ? before.me.seat : after.me.seat,
            previousStatus: before.room.status,
            previousPicks: before.picks,
          }),
        );
      },
      onRead(before, after) {
        const room = roomOf(after);
        if (after.room.status !== "paused") pausedBySelf.current = false;
        if (before === null) announcer.polite("The room is open.");
        say(before, after, [
          ...linesForSnapshot(before ? roomOf(before) : null, room),
          ...chatLinesForSnapshot(before && canReadChat(before) ? before.chat : null, after.chat, room),
        ]);
      },
    };
  }, [announcer]);
}
