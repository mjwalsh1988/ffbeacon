"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";
import { PageBody } from "@/components/app-shell/page-body";
import { SuspendedNotice } from "@/components/suspended-notice";
import { ToastProvider } from "@/components/toast";
import { DEFAULT_ANNOUNCE_SETTINGS } from "@/lib/mock-draft/announce-settings";
import { rankedPool } from "@/lib/mock-draft/gone-before";
import { adpPlacesOf } from "@/lib/mock-draft/pick-moment";
import type { RoomState } from "@/lib/mock-draft/room-store";
import type { TrayLayout } from "@/lib/mock-draft/tray-layout";
import type { CpuWeights, FormatChoice } from "@/lib/mock-draft/types";
import { useArrivalFocus } from "../arrival-focus";
import { InviteNotice } from "../invite-notice";
import { RoomAnnouncerProvider, useRoomAnnouncer } from "../room-announcer";
import { CELEBRATE_KEY, useStoredSwitch } from "../visuals/use-stored-switch";
import { LobbyRoom } from "./lobby-room";
import { NoticeFocus, RoomFailed, RoomGone, RoomLoading, type RoomGoneReason } from "./room-notices";
import { RoomShell } from "./room-shell";
import { useConnectionNews } from "./use-connection-news";
import { useOwnView } from "./use-own-view";
import { useRoomChannel } from "./use-room-channel";
import { useRoomChat } from "./use-room-chat";
import { useRoomVoice } from "./use-room-voice";
import { useTrayLayout } from "./use-tray-layout";
import { parseRoomViewParam } from "./view-links";

/**
 * One mock draft room in the browser (design spec section 5). It opens the room
 * and shows the lobby, the draft, or the notice that stands in for them.
 *
 * The room is asked for here and never by the server page: asking for it also
 * joins it, and a link that is only prefetched must not do that.
 */

/** What the server page knows that the room's own answer does not hold. */
export interface RoomPageData {
  /** The reader's own account id, which tells one signed-in member from the next in a tab. */
  memberId: string;
  formats: readonly FormatChoice[];
  cpuProfile: CpuWeights;
  /** The display name of the source behind the values and ranks. */
  sourceName: string;
  /** "" with no name, or one with a blocked word. */
  memberName: string;
  needsName: boolean;
  rookieClassYear: number;
  /** Where the member keeps the draft tray. */
  trayLayout: TrayLayout;
}

export interface RoomPageFacts extends RoomPageData {
  /** True once a screen of this room was drawn, so lost focus is worth finding. */
  startedHere: RefObject<boolean>;
}

export function RoomClient({ code, ...data }: RoomPageData & { code: string }) {
  return (
    <RoomAnnouncerProvider>
      <ToastProvider>
        <Room key={`${code} ${data.memberId}`} code={code} {...data} />
      </ToastProvider>
    </RoomAnnouncerProvider>
  );
}

const SIGNED_OUT = "You were signed out. Sign in to go back to your draft.";

/** Why a room that was on screen is gone, as far as this browser can know. */
function goneReason(state: RoomState | null): RoomGoneReason {
  if (!state) return "unknown";
  const { room, me } = state;
  if (room.status === "closed") return "closed";
  if (me.removed) return "removed";
  // Someone with a team, the owner and staff are never refused for watching.
  const watcher = me.seat === null && !me.isOwner && !me.canManage;
  return room.settings.watch === "seated" && watcher ? "drafters" : "unknown";
}

function Room({ code, ...data }: RoomPageData & { code: string }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const announcer = useRoomAnnouncer();
  const voice = useRoomVoice();
  const { api, session, view } = useRoomChannel(code, voice);
  const { phase, state } = view;
  const status = state?.room.status;
  const inDraft = status === "live" || status === "paused" || status === "complete";
  const chatOpen =
    inDraft && parseRoomViewParam(params.get("view")) === "chat" && state?.room.settings.chat === true;
  const own = useOwnView({ api, session, view: view.view, active: status === "live" || status === "paused" });
  const trayLayout = useTrayLayout(data.trayLayout, data.memberId);
  const settings = own.view?.announce ?? DEFAULT_ANNOUNCE_SETTINGS;
  const myKey = view.view?.memberKey ?? null;
  const [celebrate] = useStoredSwitch(CELEBRATE_KEY);
  const pool = view.pool?.entries;
  const adp = useMemo(() => adpPlacesOf(pool ?? []), [pool]);
  const teams = state?.room.settings.teams;
  const ranked = useMemo(() => (pool && teams ? rankedPool(pool, teams) : []), [pool, teams]);
  voice.facts.current = {
    settings,
    chatViewOpen: chatOpen,
    myKey,
    ownMessageIds: session.ownMessageIds,
    serverOffsetMs: view.serverOffsetMs,
    adp: celebrate ? adp : null,
    reads: pool && state ? { entries: pool, ranked, isSuperflex: state.room.format.isSuperflex, queue: own.view?.queue ?? [] } : null,
  };

  const chat = useRoomChat({ api, session, state, myKey, serverOffsetMs: view.serverOffsetMs });

  // Messages on screen are not read as well, if the reader chose that.
  const silent = settings.chat === "when_closed" && chatOpen;
  useEffect(() => {
    if (silent) announcer.dropChat(() => true);
  }, [silent, announcer]);

  // Kept here, so a change from the lobby to the draft does not say it again.
  const connection = useConnectionNews(view.connection, phase === "ready", status === "complete");

  /** True once this browser held the room, which a signed-out answer takes away. */
  const wasIn = useRef(false);
  if (state) wasIn.current = true;
  useEffect(() => {
    if (phase === "signed_out" && wasIn.current) announcer.polite(SIGNED_OUT);
  }, [phase, announcer]);

  // The warning is for the visit that made the room, so a reload must not repeat it.
  const query = params.toString();
  const [orderFailed] = useState(() => params.get("order") === "failed");
  useEffect(() => {
    const rest = new URLSearchParams(query);
    if (phase !== "ready" || status !== "lobby" || !rest.has("order")) return;
    rest.delete("order");
    window.history.replaceState(null, "", rest.size > 0 ? `${pathname}?${rest}` : pathname);
  }, [phase, status, query, pathname]);

  // "Create the room" leaves its button behind, so the new room's heading takes focus.
  useArrivalFocus(Boolean(state));

  const startedHere = useRef(false);
  const lobbyHeading = useRef<HTMLHeadingElement>(null);
  /** True after "Try again", whose button goes away under the reader's finger. */
  const [retried, setRetried] = useState(false);
  useEffect(() => {
    if (phase !== "ready") return;
    const loose = document.activeElement === null || document.activeElement === document.body;
    if (retried && status === "lobby" && loose) lobbyHeading.current?.focus();
    startedHere.current = true;
  }, [phase, retried, status]);

  if (phase === "signed_out") {
    return (
      <NoticeFocus key={phase} active>
        <InviteNotice code={code} signedOutLine={wasIn.current ? SIGNED_OUT : undefined} />
      </NoticeFocus>
    );
  }
  if (phase === "suspended") {
    return (
      <NoticeFocus key={phase} active>
        <SuspendedNotice />
      </NoticeFocus>
    );
  }
  if (phase === "closed") {
    return (
      <NoticeFocus key={phase} active>
        <RoomGone reason={goneReason(state)} />
      </NoticeFocus>
    );
  }
  if (phase === "failed") {
    return (
      <NoticeFocus key={phase} active>
        <RoomFailed
          message={view.problem}
          onRetry={() => {
            setRetried(true);
            startedHere.current = true;
            session.retry();
          }}
        />
      </NoticeFocus>
    );
  }
  if (!state) {
    return (
      <NoticeFocus key={phase} active={retried}>
        <RoomLoading />
      </NoticeFocus>
    );
  }

  const facts: RoomPageFacts = { ...data, startedHere };
  return (
    <PageBody>
      <SetBreadcrumbLabel value={state.room.settings.roomName} />
      {inDraft ? (
        <RoomShell
          api={api}
          session={session}
          view={{ ...view, view: own.view }}
          state={state}
          voice={voice}
          own={own}
          chat={chat}
          connection={connection}
          facts={facts}
          trayLayout={trayLayout}
        />
      ) : (
        <LobbyRoom
          api={api}
          session={session}
          state={state}
          chat={chat}
          announce={own.view?.announce ?? null}
          onChangeSettings={own.changeSettings}
          connection={connection}
          facts={facts}
          orderFailed={orderFailed}
          headingRef={lobbyHeading}
        />
      )}
    </PageBody>
  );
}
