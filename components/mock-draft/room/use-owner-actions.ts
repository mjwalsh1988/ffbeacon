"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiRefusal, RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomSession } from "@/lib/mock-draft/room-session";
import type { RoomChange } from "@/lib/mock-draft/server/results";
import type { OwnerBusy } from "../owner/owner-controls";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * Sends the owner's room changes one at a time and keeps the words for a refusal.
 * The room's own events say what was done, so only a failure is spoken here.
 */

export type RoomBusy = OwnerBusy | "remove" | "rewind";

const PICK_MOVED: Partial<Record<RoomBusy, string>> = {
  undo: "Another pick was just made. Nothing was removed.",
  computer_pick: "That pick was just made. Nothing changed.",
};

export function useOwnerActions(api: RoomApi, session: RoomSession) {
  const announcer = useRoomAnnouncer();
  const [busy, setBusy] = useState<RoomBusy | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Resolves true when it was done. A second press while one runs does nothing. */
  const run = useCallback(
    async (key: RoomBusy, path: string, body: object = {}): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setProblem(null);
      setBusy(key);
      const answer = await api.post<RoomChange>(path, body);
      // "unchanged" means it already is as asked: someone else, or a first try, did it.
      const done = answer.ok || answer.code === "unchanged";
      if (answer.ok) await session.caughtUp(answer.data);
      else {
        session.noteRefusal(answer);
        if (done) await session.readNow();
      }
      running.current = false;
      if (!mounted.current) return done;
      if (!done) {
        const words = wordsFor(key, answer as ApiRefusal);
        setProblem(words);
        announcer.polite(words);
      }
      setBusy(null);
      return done;
    },
    [api, session, announcer],
  );

  const clearProblem = useCallback(() => setProblem(null), []);
  return { busy, problem, run, clearProblem };
}

function wordsFor(key: RoomBusy, refusal: ApiRefusal): string {
  return (refusal.code === "pick_moved" && PICK_MOVED[key]) || refusal.message;
}

export type OwnerActions = ReturnType<typeof useOwnerActions>;
