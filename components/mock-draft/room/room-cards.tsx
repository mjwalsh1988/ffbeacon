"use client";

import { useCallback, useEffect, useState } from "react";
import type { RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomState } from "@/lib/mock-draft/room-store";
import type { PlayerEntry } from "@/lib/mock-draft/types";
import { ModerationConfirm } from "../chat/moderation-confirm";
import type { CardLoad } from "../card-load";
import { MemberCard, type MemberCardData } from "../member-card";
import { PlayerCard, type PlayerCardData, type PlayerCardProps } from "../player-card";
import { useRoomAnnouncer } from "../room-announcer";
import type { RoomChat } from "./use-room-chat";

/** The player and member cards with their data (design spec section 10). */

function useCardData<T>(api: RoomApi, path: string): [CardLoad<T>, () => void] {
  const [load, setLoad] = useState<CardLoad<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let gone = false;
    setLoad({ status: "loading" });
    void api.get<T>(path).then((answer) => {
      if (!gone) setLoad(answer.ok ? { status: "ready", data: answer.data } : { status: "failed" });
    });
    return () => {
      gone = true;
    };
  }, [api, path, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return [load, retry];
}

export function RoomPlayerCard({
  api,
  entry,
  ...card
}: Omit<PlayerCardProps, "load" | "onRetry"> & { api: RoomApi; entry: PlayerEntry }) {
  const [load, retry] = useCardData<PlayerCardData>(api, `/player/${entry.playerId}`);
  return <PlayerCard {...card} entry={entry} load={load} onRetry={retry} />;
}

export function RoomMemberCard({
  api,
  state,
  chat,
  memberKey,
  onClose,
  onFocusLost,
}: {
  api: RoomApi;
  state: RoomState;
  chat: RoomChat;
  /** The seat number as text, or a member's key. */
  memberKey: string;
  onClose: () => void;
  onFocusLost: () => void;
}) {
  const announcer = useRoomAnnouncer();
  const [load, retry] = useCardData<MemberCardData>(api, `/member/${encodeURIComponent(memberKey)}`);
  const [asking, setAsking] = useState(false);
  const data = load.status === "ready" ? load.data : null;
  const seat = state.seats.find((s) => String(s.seat) === memberKey) ?? null;
  const line = state.chat.find((x) => x.senderKey === memberKey);
  const name = data?.name ?? seat?.displayName ?? line?.name ?? null;
  const key = data?.memberKey ?? null;
  // The server gives a key only to someone who may mute.
  const mayMute = key !== null && state.me.canModerate && key !== chat.panel.myKey;

  const setMuted = async (on: boolean) => {
    if (key === null) return;
    const done = await chat.mute(on, { memberKey: key });
    const who = name ?? "That person";
    if (done === true) {
      announcer.polite(on ? `${who} is muted in this room.` : `${who} can send messages again.`);
    } else {
      announcer.polite(typeof done === "object" ? done.problem : "That did not work. Nothing changed.");
    }
  };

  return (
    <>
      <MemberCard
        name={name}
        load={load}
        onRetry={retry}
        onClose={onClose}
        pickCount={data?.seat == null ? 0 : state.picks.filter((pick) => pick.seat === data.seat).length}
        muted={key !== null && chat.mutedKeys.has(key)}
        onFocusLost={onFocusLost}
        {...(mayMute ? { onMute: () => setAsking(true), onUnmute: () => void setMuted(false) } : {})}
      />
      {asking && (
        <ModerationConfirm
          action="mute"
          name={name ?? "This person"}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            void setMuted(true);
          }}
        />
      )}
    </>
  );
}
