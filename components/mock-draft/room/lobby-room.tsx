"use client";

import { useState, type RefObject } from "react";
import type { AnnounceSettings } from "@/lib/mock-draft/announce-settings";
import type { ApiResult, RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomConnection, RoomSession } from "@/lib/mock-draft/room-session";
import type { RoomState } from "@/lib/mock-draft/room-store";
import type { RoomChange } from "@/lib/mock-draft/server/results";
import type { RoomSettingsError } from "@/lib/mock-draft/settings";
import { CardHostProvider } from "../card-host";
import { Lobby, type LobbyActionResult, type SeatClaimResult } from "../lobby/lobby";
import { seatOrderAfterMove } from "../lobby/seat-order";
import { SetupForm } from "../setup/setup-form";
import { ConnectionLine } from "./connection-line";
import { LobbyChat } from "./lobby-chat";
import { RoomMemberCard } from "./room-cards";
import type { RoomPageFacts } from "./room-client";
import type { RoomChat } from "./use-room-chat";
import { useUnreadChat } from "./use-unread-chat";

/**
 * The lobby with its requests. The lobby speaks its own failures, so every
 * callback hands the server's sentence back and says nothing here.
 */
export function LobbyRoom({
  api,
  session,
  state,
  chat,
  announce,
  onChangeSettings,
  connection,
  facts,
  orderFailed,
  headingRef,
}: {
  api: RoomApi;
  session: RoomSession;
  state: RoomState;
  chat: RoomChat;
  announce: AnnounceSettings | null;
  onChangeSettings: (next: AnnounceSettings) => Promise<boolean>;
  connection: RoomConnection | null;
  facts: RoomPageFacts;
  orderFailed: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { room, seats, me } = state;
  const unread = useUnreadChat(state, chat);
  const [named, setNamed] = useState(!facts.needsName);

  const settle = async (answer: ApiResult<RoomChange>): Promise<LobbyActionResult> => {
    if (answer.ok) {
      await session.caughtUp(answer.data);
      return true;
    }
    session.noteRefusal(answer);
    if (answer.code !== "unchanged") return { problem: answer.message };
    await session.readNow();
    return true;
  };
  const send = async (path: string, body: object = {}) => settle(await api.post<RoomChange>(path, body));

  const takeSeat = async (seat: number, displayName?: string): Promise<SeatClaimResult> => {
    const answer = await api.post<RoomChange>("/seat/take", { seat, ...(displayName ? { displayName } : {}) });
    if (!answer.ok && answer.code !== "no_answer") {
      session.noteRefusal(answer);
      if (answer.code === "seat_taken") return "taken";
      if (answer.code === "name_needed") return "name_needed";
      if (answer.code === "name_not_allowed") return "name_blocked";
      return { problem: answer.message };
    }
    // Only a read says which team is the reader's, and whether a lost answer arrived.
    await session.readNow();
    if (!answer.ok && session.getView().state?.me.seat !== seat) return { problem: answer.message };
    setNamed(true);
    return "ok";
  };

  return (
    <CardHostProvider
      canOpenPlayer={false}
      playerCard={() => null}
      memberCard={(key, close) => (
        <RoomMemberCard
          key={key}
          api={api}
          state={state}
          chat={chat}
          memberKey={key}
          onClose={close}
          onFocusLost={() => headingRef.current?.focus()}
        />
      )}
    >
      <ConnectionLine connection={connection} />
      <Lobby
        settings={room.settings}
        seats={seats}
        mySeat={me.seat}
        isOwner={me.isOwner}
        ownerName={room.ownerName}
        formatName={room.format.displayName}
        rookieClassYear={room.settings.rookiePicks ? room.rookieClassYear : null}
        roomUrl={`${window.location.origin}/mock-draft/${room.code}`}
        needsName={!named}
        orderFailed={orderFailed}
        headingRef={headingRef}
        chat={
          room.settings.chat ? (
            <LobbyChat chat={chat} settings={announce} onChangeSettings={onChangeSettings} />
          ) : undefined
        }
        unreadChat={unread}
        onTakeSeat={takeSeat}
        onLeaveSeat={() => send("/seat/leave")}
        onSaveTeamName={(teamName) => send("/seat/rename", { teamName })}
        onMoveSeat={(seat, to) => send("/seat/order", { from: seatOrderAfterMove(room.settings.teams, seat, to) })}
        onPlanChange={async (seat, plan) => (await send("/seat/plan", { seat, plan })) === true}
        onStart={() => send("/start")}
        onOpenSeat={(seat, displayName) => send("/seat/open", { seat, displayName })}
        onHandOver={(seat, displayName) => send("/hand-over", { seat, displayName })}
        onCloseRoom={() => send("/close")}
        renderSettings={(close) => (
          <SetupForm
            mode="edit"
            kindSlug={room.settings.draftKind}
            cpuProfile={facts.cpuProfile}
            formats={facts.formats}
            memberName={facts.memberName}
            rookieClassYear={room.rookieClassYear ?? facts.rookieClassYear}
            current={room.settings}
            peopleCount={seats.filter((seat) => seat.occupant === "member").length}
            onSave={async (changes) => {
              const answer = await api.post<RoomChange>("/settings", changes);
              if (answer.ok) {
                await session.caughtUp(answer.data);
                return { ok: true };
              }
              session.noteRefusal(answer);
              // The form has words of its own for an answer that never came.
              if (answer.code === "no_answer") throw new Error("no answer");
              return {
                ok: false,
                code: answer.code,
                message: answer.message,
                errors: answer.errors as RoomSettingsError[] | undefined,
              };
            }}
            onSaved={close}
          />
        )}
      />
    </CardHostProvider>
  );
}
