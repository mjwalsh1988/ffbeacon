"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatRanksAction } from "@/app/mock-draft/actions";
import type { AnnounceSettings } from "@/lib/mock-draft/announce-settings";
import { callRoomApi, type RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomSession } from "@/lib/mock-draft/room-session";
import type { BoardChoices } from "@/lib/mock-draft/server/board-choices";
import type { MemberView, TrayStop } from "@/lib/mock-draft/server/member-view";
import type { OrderingSelection } from "@/lib/mock-draft/types";
import type { BoardImportResult } from "../draft/board-picker";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * The reader's own part of the room: queue, list order, settings and tray. Each
 * change shows at once, except a list order, and goes back when it is not saved.
 */

export const QUEUE_NOT_SAVED = "Your queue was not saved. Try again.";
export const BOARDS_UNREAD: BoardChoices = {
  boardOffer: "unknown",
  myBoards: null,
  staffBoards: null,
  boardsProblem: "Your boards could not be read. Try again later.",
};

export function selectionOf(view: MemberView): OrderingSelection {
  switch (view.orderId) {
    case "values":
      return { id: "values", formatSlug: view.orderFormatSlug };
    case "my_board":
    case "staff_board":
      return { id: view.orderId, boardId: view.orderBoardId };
    default:
      return { id: view.orderId };
  }
}

export function useOwnView({
  api,
  session,
  view,
  active,
}: {
  api: RoomApi;
  session: RoomSession;
  view: MemberView | null;
  /** True once the draft is on, when the list and its orders are drawn. */
  active: boolean;
}) {
  const announcer = useRoomAnnouncer();

  // ---- Queue. Only its newest order matters, so sends never overlap.
  const sending = useRef(false);
  const waiting = useRef<string[] | null>(null);
  /** Shown by the shell as well as said here. */
  const [queueProblem, setQueueProblem] = useState<string | null>(null);
  const clearQueueProblem = useCallback(() => setQueueProblem(null), []);
  const changeQueue = useCallback(
    async (queue: string[]) => {
      setQueueProblem(null);
      let good = session.getView().view?.queue ?? [];
      session.editView((now) => ({ ...now, queue }));
      if (sending.current) {
        waiting.current = queue;
        return;
      }
      sending.current = true;
      const release = session.holdView();
      let next: string[] | null = queue;
      while (next) {
        const answer = await api.post("/queue", { queue: next });
        const newer: string[] | null = waiting.current;
        waiting.current = null;
        if (answer.ok) good = next;
        else if (!newer) {
          const saved = good;
          session.editView((now) => ({ ...now, queue: saved }));
          session.noteRefusal(answer);
          setQueueProblem(QUEUE_NOT_SAVED);
          announcer.polite(QUEUE_NOT_SAVED);
        }
        next = newer;
      }
      sending.current = false;
      release();
    },
    [api, session, announcer],
  );

  // ---- Settings and the tray.
  /** Choices of someone with no view of their own, which the server keeps nothing for. */
  const [kept, setKept] = useState<AnnounceSettings | null>(null);
  const shown = useMemo(
    () => (view && kept && view.memberKey === null ? { ...view, announce: kept } : view),
    [view, kept],
  );
  const changeSettings = useCallback(
    async (next: AnnounceSettings): Promise<boolean> => {
      const held = session.getView().view;
      if (!held) return false;
      // Only a finished room has no row for a reader, and it makes none.
      if (held.memberKey === null) {
        setKept(next);
        return true;
      }
      const before = held.announce;
      const keys = (Object.keys(next) as (keyof AnnounceSettings)[]).filter((key) => next[key] !== before[key]);
      if (keys.length === 0) return true;
      const only = (from: AnnounceSettings) => Object.fromEntries(keys.map((key) => [key, from[key]]));
      const release = session.holdView();
      session.editView((now) => ({ ...now, announce: next }));
      const answer = await api.post("/view", only(next));
      if (!answer.ok) {
        // Only what this change touched, so a second quick change is kept.
        session.editView((now) => ({ ...now, announce: { ...now.announce, ...only(before) } }));
        session.noteRefusal(answer);
      }
      release();
      return answer.ok;
    },
    [api, session],
  );

  const changeTray = useCallback(
    async (trayStop: TrayStop) => {
      const release = session.holdView();
      session.editView((now) => ({ ...now, trayStop }));
      // The tray has already moved. A stop that was not saved is only not remembered.
      await api.post("/view", { trayStop });
      release();
    },
    [api, session],
  );

  // ---- List order.
  const saveOrder = useCallback(
    async (selection: OrderingSelection) => {
      const release = session.holdView();
      const answer = await api.post<MemberView>("/order", selection);
      if (answer.ok) {
        const { orderId, orderFormatSlug, orderBoardId, imported } = answer.data;
        session.editView((now) => ({ ...now, orderId, orderFormatSlug, orderBoardId, imported }));
      } else {
        session.noteRefusal(answer);
      }
      release();
      return answer;
    },
    [api, session],
  );

  const chooseOrder = useCallback(
    async (selection: OrderingSelection) => (await saveOrder(selection)).ok,
    [saveOrder],
  );

  const chooseBoard = useCallback(
    async (
      id: "my_board" | "staff_board",
      boardId: string,
    ): Promise<BoardImportResult | { problem: string } | false> => {
      const answer = await saveOrder({ id, boardId });
      if (!answer.ok) return answer.code === "no_answer" ? false : { problem: answer.message };
      const inPool = new Set(
        session.getView().pool?.entries.flatMap((entry) => (entry.kind === "player" ? [entry.playerId] : [])),
      );
      const players = answer.data.imported?.playerIds ?? [];
      return { skippedPlayers: players.filter((playerId) => !inPool.has(playerId)).length };
    },
    [saveOrder, session],
  );

  // ---- Another format's rankings, for a list ordered by them.
  const slug = active && view?.orderId === "values" ? view.orderFormatSlug : null;
  const [ranks, setRanks] = useState<ReadonlyMap<string, ReadonlyMap<string, number>>>(new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!slug || asked.current.has(slug)) return;
    asked.current.add(slug);
    formatRanksAction(slug)
      .then((answer) => {
        if (!answer.ok) throw new Error(answer.message);
        setRanks((now) => new Map(now).set(slug, new Map(answer.ranks)));
      })
      // Asked again the next time it is chosen. The list says it is not available.
      .catch(() => asked.current.delete(slug));
  }, [slug]);

  // ---- Boards.
  const [boards, setBoards] = useState<BoardChoices | null>(null);
  const loadingBoards = useRef(false);
  const loadBoards = useCallback(async () => {
    if (loadingBoards.current) return;
    loadingBoards.current = true;
    const answer = await callRoomApi<BoardChoices>("/boards");
    loadingBoards.current = false;
    setBoards(answer.ok ? answer.data : BOARDS_UNREAD);
  }, []);
  useEffect(() => {
    if (active) void loadBoards();
  }, [active, loadBoards]);

  const formatRanks = slug ? (ranks.get(slug) ?? null) : null;
  return useMemo(
    () => ({
      /** The reader's view as the screens should use it. */
      view: shown,
      changeQueue,
      queueProblem,
      clearQueueProblem,
      changeSettings,
      changeTray,
      chooseOrder,
      chooseBoard,
      formatRanks,
      boards,
      loadBoards,
    }),
    [
      shown,
      changeQueue,
      queueProblem,
      clearQueueProblem,
      changeSettings,
      changeTray,
      chooseOrder,
      chooseBoard,
      formatRanks,
      boards,
      loadBoards,
    ],
  );
}

export type OwnView = ReturnType<typeof useOwnView>;
