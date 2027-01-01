"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMobileNav } from "@/components/app-shell/sidebar-state";
import { DEFAULT_ANNOUNCE_SETTINGS } from "@/lib/mock-draft/announce-settings";
import { pickedName } from "@/lib/mock-draft/announce-lines";
import { spotFor } from "@/lib/mock-draft/lineup-spot";
import { marksOf } from "@/lib/mock-draft/pick-marks";
import { adpPlacesOf } from "@/lib/mock-draft/pick-moment";
import { judgePicks } from "@/lib/mock-draft/pick-value";
import type { RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomConnection, RoomSession, SessionView } from "@/lib/mock-draft/room-session";
import {
  indexEntries,
  msLeftNow,
  openTeams,
  roomTurn,
  teamNameOf,
  type RoomState,
} from "@/lib/mock-draft/room-store";
import { teamAges, teamWindow } from "@/lib/mock-draft/team-window";
import { sideTrayWidth } from "@/lib/mock-draft/tray-layout";
import { roomSummaryText } from "@/lib/mock-draft/room-summary-text";
import { buildTeamRoster } from "@/lib/mock-draft/roster";
import type { RoomChange } from "@/lib/mock-draft/server/results";
import type { OrderingSelection, PoolEntry } from "@/lib/mock-draft/types";
import { AnnounceSettingsDialog } from "../announce-settings-dialog";
import { seatPlan } from "../board/board-helpers";
import { BoardView, type BoardLayout, type BoardViewHandle } from "../board/board-view";
import { DraftTray, type TrayStop } from "../board/draft-tray";
import { CardHostProvider } from "../card-host";
import { ChatPanel } from "../chat/chat-panel";
import { ChatAndLog } from "../chat/chat-and-log";
import { LogPanel } from "../chat/log-panel";
import { AVAILABLE_PLAYERS_ID, DraftView } from "../draft/draft-view";
import type { OrderControlProps } from "../draft/order-control";
import { PhoneSheets } from "../draft/phone-sheets";
import { useDraftRead } from "../draft/use-draft-read";
import { useCompare } from "../draft/use-compare";
import { RosterPanel } from "../draft/roster-panel";
import { RunStrip } from "../draft/run-strip";
import { NAME_BLOCKED, NAME_MISSING, NameDialog } from "../lobby/name-dialog";
import { ActingBanner } from "../owner/acting-banner";
import { FIXED_PICK_LINE, FixPickDialog } from "../owner/fix-pick-dialog";
import { OwnerControls } from "../owner/owner-controls";
import { ReadTheRoom } from "../read-the-room";
import { useRoomAnnouncer } from "../room-announcer";
import { TeamsView } from "../teams/teams-view";
import { useLatestCallback } from "../use-latest-callback";
import { useSame } from "../use-same";
import { LineupCells } from "../visuals/lineup-row";
import { CELEBRATE_KEY, useStoredSwitch } from "../visuals/use-stored-switch";
import { AutopickNotice } from "./autopick-notice";
import { BoardSlot } from "./board-slot";
import { ChatSlot, CompactChat } from "./chat-slot";
import { ClockBand, SEE_RESULTS_LINK_ID, type OnClockTeam } from "./clock-band";
import { ClockVoice } from "./clock-voice";
import { ConnectionLine } from "./connection-line";
import { DraftPath } from "./draft-path";
import { DraftProgress } from "./draft-progress";
import { FinishedViewLinks } from "./finished-view-links";
import { PickMoment } from "./pick-moment";
import { PoolWait } from "./pool-wait";
import type { RoomPageFacts } from "./room-client";
import { RoomMemberCard, RoomPlayerCard } from "./room-cards";
import { ROOM_CONTROLS_BUTTON_ID, RoomHeader } from "./room-header";
import { RoomTabBar } from "./room-tab-bar";
import { StartOverlay } from "./start-overlay";
import { TakeTeamDialog } from "./take-team-dialog";
import { useDraftTurn } from "./use-draft-turn";
import { useFocusRescue } from "./use-focus-rescue";
import { useOwnerActions, type RoomBusy } from "./use-owner-actions";
import { selectionOf, type OwnView } from "./use-own-view";
import type { RoomChat } from "./use-room-chat";
import type { RoomVoice } from "./use-room-voice";
import { useTrayState, type TrayLayoutChoice } from "./use-tray-layout";
import { useUnreadChat } from "./use-unread-chat";
import { ViewLinks, parseRoomViewParam, roomViewHref, type RoomView } from "./view-links";

/**
 * A room whose draft has started: live, paused or finished (design spec section
 * 5). It lays out the parts, gives each one its data and sends what it asks for.
 * The lobby is lobby-room.tsx, and everything before a room is on screen is
 * room-client.tsx.
 *
 * WHO SPEAKS. Room news comes from use-room-voice.ts. A part that shows a failure
 * and says it (orders, boards, chat, settings) is handed the words and nothing is
 * said here. Refused picks and refused owner actions are said by their hooks.
 * Whatever failed is also a line of text here, which is not a live region.
 *
 * FOCUS moves only when the control under it is gone, or right after the
 * reader's own press. use-focus-rescue.ts catches every case with no rule of its own.
 *
 * DRAWING. Every room event draws this again. The Draft view and the tray are memoized, so
 * what they are given has to be the same object until it says something else. The compact
 * chat reads its own messages (chat-slot.tsx) for the same reason.
 */

type Dialog = "controls" | "fix" | "settings" | "take" | null;

const NO_ENTRIES: readonly PoolEntry[] = [];
const COMPACT_CHAT = <CompactChat />;
const NO_JUDGMENTS: ReturnType<typeof judgePicks> = new Map();

export interface RoomShellProps {
  api: RoomApi;
  session: RoomSession;
  view: SessionView;
  state: RoomState;
  voice: RoomVoice;
  own: OwnView;
  chat: RoomChat;
  /** What to say about live updates. Null while a trouble is too new to tell. */
  connection: RoomConnection | null;
  facts: RoomPageFacts;
  /** Where the reader keeps the draft tray, and how to change it. */
  trayLayout: TrayLayoutChoice;
}

export function RoomShell({
  api,
  session,
  view,
  state,
  voice,
  own,
  chat,
  connection,
  facts,
  trayLayout,
}: RoomShellProps) {
  const announcer = useRoomAnnouncer();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const nav = useMobileNav();
  const { room, seats, picks, me } = state;
  const { settings } = room;
  const status = room.status as "live" | "paused" | "complete";
  const running = status !== "complete";
  const shown = parseRoomViewParam(new URLSearchParams(search).get("view"));
  const resultsHref = `/mock-draft/${room.code}/results`;
  const announce = view.view?.announce ?? DEFAULT_ANNOUNCE_SETTINGS;
  const queue = useMemo(() => view.view?.queue ?? [], [view.view?.queue]);
  const imported = view.view?.imported ?? null;

  const entries = view.pool?.entries ?? NO_ENTRIES;
  const byId = useMemo(() => indexEntries(entries), [entries]);
  const now = useMemo(() => roomTurn(state), [state]);
  const compare = useCompare(byId, picks, seats);
  const myPicks = useMemo(() => picks.filter((pick) => pick.seat === me.seat), [picks, me.seat]);
  const myTeam = useMemo(
    () => (me.seat === null ? null : { lineup: settings.lineup, picks: myPicks }),
    [me.seat, settings.lineup, myPicks],
  );
  // Worked out again only when a pick is made. With no pool there is no ADP to judge by,
  // and a steal is never called on half of the rule.
  const adp = useMemo(() => adpPlacesOf(entries), [entries]);
  const judged = useMemo(() => (adp === null ? NO_JUDGMENTS : judgePicks(picks, adp)), [picks, adp]);
  const marks = useMemo(() => marksOf(judged), [judged]);
  const made = useMemo(() => new Set(picks.map((pick) => pick.pickNo)), [picks]);
  const read = useDraftRead({
    entries,
    picks,
    teams: settings.teams,
    rounds: settings.rounds,
    draftOrder: settings.draftOrder,
    lineup: settings.lineup,
    isSuperflex: room.format.isSuperflex,
    mySeat: me.seat,
    queue,
    seats,
    currentPickNo: now.pickNo,
    running,
  });
  const lean = useMemo(
    () => (me.seat === null ? null : teamWindow(teamAges(entries, picks, settings.teams), me.seat)),
    [entries, picks, settings.teams, me.seat],
  );
  const [celebrate] = useStoredSwitch(CELEBRATE_KEY);
  const trayState = useTrayState(trayLayout.layout);
  /** Kept here, so it lasts through a change of view. It starts closed on every visit. */
  const [phoneTrayOpen, setPhoneTrayOpen] = useState(false);
  // The server's word: a changed pick has the newest seq and is still not the last.
  const last = picks.find((pick) => pick.pickNo === room.lastPickNo) ?? null;

  const headingRef = useRef<HTMLHeadingElement>(null);
  const chatHeading = useRef<HTMLHeadingElement>(null);
  const trayHeading = useRef<HTMLHeadingElement>(null);
  const board = useRef<BoardViewHandle>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [fixPickNo, setFixPickNo] = useState<number | null>(null);
  const [fixed, setFixed] = useState(false);
  const [layout, setLayout] = useState<BoardLayout>("board");
  const chatOn = settings.chat;

  const focusView = useCallback(() => (headingRef.current ?? chatHeading.current)?.focus(), []);
  /** Set by a press that ends in the Draft view, until that view is on screen. */
  const [focusDraft, setFocusDraft] = useState(false);
  useEffect(() => {
    if (!focusDraft || shown !== "draft") return;
    setFocusDraft(false);
    (document.getElementById(AVAILABLE_PLAYERS_ID) ?? headingRef.current)?.focus();
  }, [focusDraft, shown]);

  const openView = useCallback(
    (next: RoomView) => {
      if (next !== shown) window.history.pushState(null, "", roomViewHref(pathname, search, next));
    },
    [shown, pathname, search],
  );

  // ---- Owner and drafting -------------------------------------------------

  const owner = useOwnerActions(api, session);
  const sayFixed = useCallback(() => {
    setFixed(true);
    announcer.polite(FIXED_PICK_LINE);
  }, [announcer]);
  const drafting = useDraftTurn({
    api,
    session,
    state,
    entries: byId,
    onPicked: (done) => {
      if (done.kind === "change") sayFixed();
    },
  });
  const { turn, pickNo, banner, setActing, draftingEntryId, refusal, draft } = drafting;

  useEffect(() => {
    if (status !== "paused") setFixed(false);
  }, [status]);

  /** Why taking back control failed. */
  const [takeBackProblem, setTakeBackProblem] = useState<string | null>(null);
  /** The next action makes an old failure out of date. */
  const clearProblems = () => {
    owner.clearProblem();
    setTakeBackProblem(null);
    own.clearQueueProblem();
  };
  const problem = owner.problem ?? takeBackProblem ?? own.queueProblem;

  const openDialog = (next: Dialog) => {
    clearProblems();
    setDialog(next);
  };
  /** The dialog has shown its own failure, so the page does not repeat it. */
  const closeDialog = () => openDialog(null);
  const act = async (key: RoomBusy, path: string, body: object = {}) => {
    clearProblems();
    return owner.run(key, path, body);
  };
  const changeQueue = useLatestCallback((next: string[]) => {
    clearProblems();
    void own.changeQueue(next);
  });
  const changeTray = useLatestCallback((stop: TrayStop) => void own.changeTray(stop));
  const backToBoard = useCallback(() => board.current?.focusBoard(), []);
  const openFix = async (at: number | null) => {
    // A pick can only be fixed while nobody is on the clock.
    if (status === "live" && !(await act("pause", "/pause"))) return;
    setFixPickNo(at);
    openDialog("fix");
  };
  const fix = async (key: "remove" | "rewind", at: number) => {
    const path = key === "remove" ? "/pick/remove" : "/pick/roll-back";
    if (!(await act(key, path, { pickNo: at }))) return;
    closeDialog();
    sayFixed();
  };
  const startActing = (kind: "pick" | "change", at: number) => {
    closeDialog();
    setActing({ kind, pickNo: at });
    openView("draft");
  };

  // Owner parts and open questions end with the draft, or with the rights to them.
  const mayControl = me.isOwner || me.canManage;
  useEffect(() => {
    if (!running) setDialog((open) => (open === "settings" ? open : null));
    else if (!mayControl) setDialog((open) => (open === "controls" || open === "fix" ? null : open));
    else if (!me.isOwner) setDialog((open) => (open === "fix" ? null : open));
  }, [running, mayControl, me.isOwner]);

  // ---- Taking a team, and taking control back ------------------------------

  const free = openTeams(seats);
  const canTake = running && me.seat === null && free.length > 0;
  const [taking, setTaking] = useState<number | null>(null);
  const [takeProblem, setTakeProblem] = useState<string | null>(null);
  const [nameFor, setNameFor] = useState<number | null>(null);
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  /** The team the reader's own press gave them, until focus has moved. */
  const [tookTeam, setTookTeam] = useState<number | null>(null);

  const takeTeam = async (seat: number, displayName?: string) => {
    if (taking !== null) return;
    if (facts.needsName && !displayName && nameFor === null) {
      setNameProblem(null);
      setDialog(null);
      return setNameFor(seat);
    }
    clearProblems();
    setTaking(seat);
    setTakeProblem(null);
    setNameProblem(null);
    const answer = await api.post<RoomChange>("/seat/take", { seat, ...(displayName ? { displayName } : {}) });
    if (answer.ok || answer.code === "no_answer") await session.readNow();
    setTaking(null);
    if (answer.ok || session.getView().state?.me.seat === seat) {
      setDialog(null);
      setNameFor(null);
      setTookTeam(seat);
      return;
    }
    session.noteRefusal(answer);
    if (answer.code === "name_needed" || answer.code === "name_not_allowed") {
      // The name step says its own problem.
      setDialog(null);
      setNameFor(seat);
      setNameProblem(answer.code === "name_needed" ? (displayName ? NAME_MISSING : null) : NAME_BLOCKED);
      return;
    }
    setNameFor(null);
    setTakeProblem(answer.message);
    setDialog("take");
    announcer.polite(answer.message);
  };
  useEffect(() => {
    if (tookTeam === null) return;
    setTookTeam(null);
    announcer.polite(`You have team ${tookTeam}.`);
    focusView();
  }, [tookTeam, announcer, focusView]);

  const mySeat = seats.find((s) => s.seat === me.seat) ?? null;
  const [takingBack, setTakingBack] = useState(false);
  const takeBack = async () => {
    if (takingBack || !mySeat) return;
    clearProblems();
    setTakingBack(true);
    const answer = await api.post<RoomChange>("/seat/autopick", { seat: mySeat.seat, autopick: false });
    if (answer.ok) await session.caughtUp(answer.data);
    setTakingBack(false);
    if (answer.ok || answer.code === "unchanged") {
      announcer.polite("You are picking again.");
      openView("draft");
      setFocusDraft(true);
      return;
    }
    session.noteRefusal(answer);
    setTakeBackProblem(answer.message);
    announcer.polite(answer.message);
  };

  // ---- The site's bar and this room's bar: exactly one at a time ------------

  const { setTabsReplaced } = nav;
  useEffect(() => {
    setTabsReplaced(running);
    return () => setTabsReplaced(false);
  }, [running, setTabsReplaced]);
  const barDrawn = running && nav.tabsReplaced;

  // ---- Focus after someone else changed the screen ------------------------

  /**
   * What to focus once the screen has settled, if nothing has it by then. At first
   * only for a reader who came from the lobby or pressed "Try again" here.
   */
  const wanted = useRef<"results" | "view" | null>(facts.startedHere.current ? "view" : null);
  const was = useRef({ status, seat: me.seat });
  if (was.current.status !== status || was.current.seat !== me.seat) {
    if (status === "complete" && was.current.status !== "complete") wanted.current = "results";
    else if (was.current.seat !== null && me.seat === null) wanted.current = "view";
    was.current = { status, seat: me.seat };
  }
  useEffect(() => {
    if (!wanted.current) return;
    // Dialogs give focus back as they close, and the bar takes its buttons with it.
    const closing = wanted.current === "results" && dialog !== null && dialog !== "settings";
    if (closing || barDrawn !== running) return;
    const target = wanted.current;
    wanted.current = null;
    const loose = document.activeElement === null || document.activeElement === document.body;
    if (!loose) return;
    if (target === "results") document.getElementById(SEE_RESULTS_LINK_ID)?.focus();
    else focusView();
  });

  // Last, so every part that knows a better place has had its turn. While a press
  // of the reader's own is still running, what comes after it moves focus.
  const rescueFocus = useFocusRescue(
    focusView,
    () =>
      wanted.current !== null || takingBack || focusDraft || taking !== null || draftingEntryId !== null,
  );

  // ---- Chat -----------------------------------------------------------------

  const unread = useUnreadChat(state, chat);

  // ---- What the views share -------------------------------------------------

  const choice = useSame<OrderingSelection>(
    view.view ? selectionOf(view.view) : { id: "values", formatSlug: null },
  );
  const { sourceName, formats } = facts;
  const { boards, loadBoards, chooseOrder, chooseBoard, formatRanks } = own;
  const adpAsOf = view.pool?.adpAsOf ?? null;
  const boardName = imported?.label ?? null;
  const inTray = shown === "board";
  const orderProps = useMemo((): Omit<OrderControlProps, "mode"> => {
    const slot = (kind: "mine" | "staff", close: () => void, done: () => void) => {
      const id = kind === "mine" ? "my_board" : "staff_board";
      const inUse = (choice.id === "my_board" || choice.id === "staff_board") && choice.id === id ? choice.boardId : null;
      return (
        <BoardSlot
          kind={kind}
          mode={inTray ? "tray" : "list"}
          boards={boards}
          onLoad={loadBoards}
          formatSlug={room.format.slug}
          inUseBoardId={inUse ?? null}
          onUse={(boardId) => chooseBoard(id, boardId)}
          onBack={close}
          onDone={done}
        />
      );
    };
    return {
      choice,
      onChoose: chooseOrder,
      sourceName,
      formats,
      roomFormat: room.format,
      adpAsOf,
      boardAccess: boards?.boardOffer === "member",
      boardName,
      mineSlot: (close, done) => slot("mine", close, done),
      staffSlot: (close, done) => slot("staff", close, done),
    };
  }, [choice, chooseOrder, sourceName, formats, room.format, adpAsOf, boards, boardName, inTray, loadBoards, chooseBoard]);

  const { teams, lineup, rookiePicks, cpuAutopick } = settings;
  const { pickWasRead } = voice;
  const askBeforeDraft = announce.confirmDraft;
  const list = useMemo(() => ({
    entries,
    picks,
    teams,
    lineup,
    rookiePicks,
    board: imported,
    formatRanks,
    mySeat: me.seat,
    turn,
    pickNo,
    draftingEntryId,
    refusal,
    askBeforeDraft,
    pickWasRead,
    onDraft: draft,
    queue,
    read,
  }), [
    entries, picks, teams, lineup, rookiePicks, imported, formatRanks, me.seat, turn, pickNo,
    draftingEntryId, refusal, askBeforeDraft, pickWasRead, draft, queue, read,
  ]);
  const actingBanner = useMemo(
    () =>
      banner && (
        <ActingBanner
          {...banner}
          onCancel={() => {
            setActing(null);
            document.getElementById(ROOM_CONTROLS_BUTTON_ID)?.focus();
          }}
        />
      ),
    [banner, setActing],
  );
  const onDraftView = shown === "draft";
  const roster = useMemo(
    () =>
      me.seat === null || !onDraftView ? undefined : (
        <RosterPanel
          variant="rail"
          lineup={lineup}
          picks={picks}
          seat={me.seat}
          teams={teams}
          entries={entries}
          window={lean}
        />
      ),
    [onDraftView, me.seat, lineup, picks, teams, entries, lean],
  );
  const phoneButtons = useMemo(
    () =>
      onDraftView ? (
        <PhoneSheets {...list} choice={choice} cpuAutopick={cpuAutopick} onQueueChange={changeQueue} window={lean} />
      ) : undefined,
    [onDraftView, list, choice, cpuAutopick, changeQueue, lean],
  );

  const onClock: OnClockTeam | null = now.seat && {
    teamName: teamNameOf(seats, now.seat.seat),
    memberName: now.seat.occupant === "member" ? now.seat.displayName : null,
    kind: now.seat.occupant === "member" ? "member" : settings.cpuAutopick ? "computer" : "empty",
    isMe: now.seat.seat === me.seat,
    cpuPlan: seatPlan(now.seat),
    autopick: now.seat.autopick,
  };
  const myTurn = now.seat !== null && now.seat.seat === me.seat;
  // Only for a reader who watched it start, and not over their own first pick.
  const [opening] = useState(
    () => facts.startedHere.current && status === "live" && picks.length === 0 && !myTurn,
  );
  const onClockName = now.seat ? teamNameOf(seats, now.seat.seat) : null;

  /** Only when asked. The marks are in rank order, best first. */
  const likelyGoneNames = () =>
    [...read.marks].flatMap(([id, level]) => (level === "likely" ? [byId.get(id)] : [])).flatMap((entry) => (entry?.kind === "player" ? [entry.name] : []));

  const trayDrawn = inTray && running && view.pool !== null;
  /** An open phone tray, and a fully open one at the bottom, reach up to the clock band. */
  const trayAtBand =
    trayDrawn &&
    (trayState.place === "phone" ? phoneTrayOpen : trayState.place === "bottom" && view.view?.trayStop === "tall");

  const openedView = (): ReactNode => {
    if (shown === "board") {
      return (
        <BoardView
          seats={seats}
          rounds={settings.rounds}
          order={settings.draftOrder}
          picks={picks}
          entries={entries}
          mySeat={me.seat}
          onClockPickNo={now.pickNo}
          latestPickNo={last?.pickNo ?? null}
          onEditPick={me.isOwner && status === "paused" ? (at) => void openFix(at) : undefined}
          // With no player list nothing was judged, and "0 steals" would be untrue.
          marks={adp === null ? undefined : marks}
          strip={<RunStrip picks={picks} />}
          layout={layout}
          onLayoutChange={setLayout}
          headingRef={headingRef}
          handleRef={board}
          onGoToTray={() => {
            // Beside the board it is always open, and the saved height is for the bottom of the screen.
            if (trayState.place === "phone") setPhoneTrayOpen(true);
            else if (trayState.place === "bottom" && (view.view?.trayStop ?? "collapsed") === "collapsed") void own.changeTray("half");
            // The page is scrolled here, as a browser only brings the heading to the nearest edge.
            trayHeading.current?.focus({ preventScroll: true });
            board.current?.showTray();
          }}
          trayState={trayState}
          tray={
            running && view.pool ? (
              <DraftTray
                {...list}
                onQueueChange={changeQueue}
                onClockName={onClockName}
                onClockIsMe={myTurn}
                order={orderProps}
                stop={view.view?.trayStop ?? null}
                onStopChange={changeTray}
                state={trayState}
                onLayoutChange={trayLayout.change}
                saveProblem={trayLayout.problem}
                phoneOpen={phoneTrayOpen}
                onPhoneOpenChange={setPhoneTrayOpen}
                onBackToBoard={backToBoard}
                headingRef={trayHeading}
                banner={actingBanner}
              />
            ) : undefined
          }
        />
      );
    }
    if (shown === "teams") {
      return (
        <TeamsView
          seats={seats}
          lineup={settings.lineup}
          picks={picks}
          entries={entries}
          mySeat={me.seat}
          headingRef={headingRef}
        />
      );
    }
    if (shown === "chat") {
      return (
        <ChatAndLog
          chatEnabled={chatOn}
          chat={<ChatPanel {...chat.panel} compact={false} fill />}
          log={<LogPanel seats={seats} picks={picks} entries={entries} order={settings.draftOrder} marks={adp === null ? undefined : marks} mySeat={me.seat} />}
          headingRef={chatHeading}
        />
      );
    }
    return null;
  };

  return (
    <CardHostProvider
      // The player route answers only while the draft is on, and needs the list.
      canOpenPlayer={running && view.pool !== null}
      playerCard={(entryId, close) => {
        const entry = byId.get(entryId);
        if (entry?.kind !== "player") return null;
        const pick = picks.find((p) => p.entryId === entryId);
        const queued = queue.includes(entryId);
        return (
          <RoomPlayerCard
            key={entryId}
            api={api}
            entry={entry}
            onClose={close}
            turn={turn}
            drafted={pick ? { teamName: teamNameOf(seats, pick.seat), pickNo: pick.pickNo } : null}
            pickNo={pickNo}
            pickedForMe={(at) => me.seat !== null && picks.some((p) => p.pickNo === at && p.seat === me.seat)}
            pickWasRead={voice.pickWasRead}
            sourceName={facts.sourceName}
            formatName={room.format.displayName}
            draftingEntryId={draftingEntryId}
            askBeforeDraft={announce.confirmDraft}
            spot={
              me.seat === null
                ? null
                : spotFor(
                    settings.lineup,
                    picks.filter((p) => p.seat === me.seat),
                    entry,
                  )
            }
            team={myTeam}
            teams={settings.teams}
            compare={compare}
            gone={read.turn?.onClock ? read.marks.get(entryId) : undefined}
            refusal={refusal}
            onDraft={draft}
            queued={queued}
            canQueue={me.seat !== null && running}
            onToggleQueue={() => {
              changeQueue(queued ? queue.filter((id) => id !== entryId) : [...queue, entryId]);
              announcer.polite(`${entry.name} ${queued ? "removed from" : "added to"} your queue.`);
            }}
            onFocusLost={focusView}
          />
        );
      }}
      memberCard={(key, close) => (
        <RoomMemberCard
          key={key}
          api={api}
          state={state}
          chat={chat}
          memberKey={key}
          onClose={close}
          onFocusLost={focusView}
        />
      )}
    >
      {/* No box of its own. Focus inside the room's dialogs counts too, as they are portals. */}
      <div className="contents" onFocusCapture={rescueFocus}>
        <RoomHeader
          status={status}
          roomName={settings.roomName}
          myTeam={mySeat && { seat: mySeat.seat, teamName: mySeat.teamName }}
          formatName={room.format.displayName}
          teams={settings.teams}
          rounds={settings.rounds}
          rookiePicks={settings.rookiePicks}
          thirdRoundReversal={settings.draftOrder === "snake_3rr"}
          isOwner={me.isOwner}
          canManage={me.canManage && !me.isOwner}
          canTakeTeam={canTake}
          pauseBusy={owner.busy === "pause"}
          onPause={() => void act("pause", "/pause")}
          onResume={() => void act("pause", "/resume")}
          onOpenControls={() => openDialog("controls")}
          onOpenSettings={() => openDialog("settings")}
          onTakeTeam={() => {
            setTakeProblem(null);
            openDialog("take");
          }}
          readTheRoom={
          <ReadTheRoom
            shortcut={announce.shortcut}
            build={() =>
              roomSummaryText({
                status,
                mySeat: me.seat,
                msLeft: msLeftNow(state, view.serverOffsetMs),
                pickTimerSeconds: settings.pickTimerSeconds,
                teams: settings.teams,
                rounds: settings.rounds,
                draftOrder: settings.draftOrder,
                seats,
                picks,
                likelyGone: likelyGoneNames(),
              })
            }
          />
          }
        />
        <ClockBand
          status={status}
          deadlineAt={status === "live" ? room.deadlineAt : null}
          pausedRemainingMs={status === "paused" ? room.pausedRemainingMs : null}
          serverOffsetMs={view.serverOffsetMs}
          pickNo={now.pickNo}
          teams={settings.teams}
          totalPicks={now.totalPicks}
          onClock={onClock}
          isOwner={me.isOwner}
          mine={me.seat === null ? null : { picksUntil: now.picksUntilMine }}
          pickTimerSeconds={settings.pickTimerSeconds}
          cpuAutopick={settings.cpuAutopick}
          cpuPickSpeedSeconds={settings.cpuPickSpeedSeconds}
          pausedAutomatically={voice.pausedBySelf.current}
          resultsHref={resultsHref}
          path={
            running && now.pickNo !== null ? (
              <DraftPath
                pickNo={now.pickNo}
                totalPicks={now.totalPicks}
                made={made}
                teams={settings.teams}
                order={settings.draftOrder}
                seats={seats}
                mySeat={me.seat}
              />
            ) : !running && me.seat !== null ? (
              <LineupCells
                starters={
                  buildTeamRoster(
                    settings.lineup,
                    picks.filter((pick) => pick.seat === me.seat),
                  ).starters
                }
                className="mt-3"
              />
            ) : undefined
          }
          over={opening && <StartOverlay teams={settings.teams} mySeat={me.seat} />}
          below={
            <PickMoment
              picks={picks}
              seats={seats}
              teams={settings.teams}
              mySeat={me.seat}
              isOwner={me.isOwner}
              myTurn={myTurn}
              byId={byId}
              judged={judged}
              adp={adp}
              enabled={celebrate}
              besideTray={trayDrawn ? sideTrayWidth(trayState) : null}
              atFoot={trayAtBand}
              onFocusLost={focusView}
            />
          }
        />
        {now.pickNo !== null && (
          <ClockVoice
            deadlineAt={status === "live" ? room.deadlineAt : null}
            pausedRemainingMs={status === "paused" ? room.pausedRemainingMs : null}
            serverOffsetMs={view.serverOffsetMs}
            pickNo={now.pickNo}
            myTurn={now.seat?.seat === me.seat && me.seat !== null}
            status={status}
            pickTimerSeconds={settings.pickTimerSeconds}
            settings={announce}
          />
        )}
        <div className="mt-6 space-y-6 room-max:!mt-3 room-max:space-y-4">
          <ViewLinks view={shown} pathname={pathname} search={search} chatOn={chatOn} unreadChat={unread}
            under={<DraftProgress made={picks.length} rounds={settings.rounds} totalPicks={now.totalPicks} />}
          />
          {!running && (
            <FinishedViewLinks view={shown} pathname={pathname} search={search} chatOn={chatOn} unreadChat={unread} />
          )}
          <ConnectionLine connection={connection} finished={status === "complete"} />
          {/* Said already by whatever failed, so this is plain text and not a live region. */}
          {dialog === null && problem && (
            <p className="border-l-4 border-flare-ink pl-3 text-sm text-ink">{problem}</p>
          )}
          {running && mySeat?.autopick && (
            <AutopickNotice
              onTakeBack={() => void takeBack()}
              busy={takingBack}
              announce={voice.autopickBySelf.current}
            />
          )}
          {fixed && status === "paused" && <p className="border-l-4 border-lamp pl-3 text-sm text-ink">{FIXED_PICK_LINE}</p>}
          {running && !view.pool && <PoolWait failed={view.poolFailed} onRetry={session.retryPool} />}

          {/* The Draft view stays in the page, so its search, filter and place are kept. */}
          <div hidden={!onDraftView}>
            <ChatSlot.Provider value={chat.panel}>
              <DraftView
                {...list}
                shown={onDraftView}
                cpuAutopick={cpuAutopick}
                onQueueChange={changeQueue}
                order={orderProps}
                headingRef={onDraftView ? headingRef : undefined}
                banner={onDraftView ? actingBanner : undefined}
                roster={roster}
                // One chat panel at a time: here, or in the Chat view.
                chat={chatOn && onDraftView ? COMPACT_CHAT : undefined}
                phoneButtons={phoneButtons}
              />
            </ChatSlot.Provider>
          </div>
          {openedView()}
      </div>

      {barDrawn && (
        <RoomTabBar
          view={shown}
          pathname={pathname}
          search={search}
          chatOn={chatOn}
          unreadChat={unread}
          menuOpen={nav.mobileOpen}
          onOpenMenu={() => nav.setMobileOpen(true)}
          menuButtonRef={nav.menuTriggerRef}
        />
      )}

      {running && mayControl && (
        <OwnerControls
          open={dialog === "controls"}
          onClose={closeDialog}
          isOwner={me.isOwner}
          status={status}
          onClockTeamName={onClockName ?? "No team"}
          lastPick={last && { pickNo: last.pickNo, name: pickedName(last, picks, settings.teams) }}
          settings={settings}
          teams={seats.map((seat) => ({
            seat: seat.seat,
            teamName: teamNameOf(seats, seat.seat),
            memberName: seat.occupant === "member" ? (seat.displayName ?? "Someone") : null,
            badge: seat.badge,
            autopick: seat.autopick,
            isOwnerSeat: seat.seat === room.ownerSeat,
          }))}
          busy={owner.busy === "remove" || owner.busy === "rewind" ? null : owner.busy}
          problem={owner.problem}
          onPause={() => void act("pause", "/pause")}
          onResume={() => void act("pause", "/resume")}
          onRestartClock={() => void act("restart", "/reset-clock")}
          onChangeSettings={(change) => void act("settings", "/live-settings", change)}
          onPickForTeam={() => {
            if (now.pickNo !== null) startActing("pick", now.pickNo);
          }}
          onComputerPick={() => {
            if (now.pickNo !== null) void act("computer_pick", "/pick/computer", { pickNo: now.pickNo });
          }}
          onUndoLast={(at) => void act("undo", "/pick/undo", { pickNo: at })}
          onChooseFix={() => void openFix(null)}
          onSetAutopick={(seat, autopick) => void act(`autopick:${seat}`, "/seat/autopick", { seat, autopick })}
          onOpenSeat={(seat) => void act(`open:${seat}`, "/seat/open", named(seat))}
          onMakeOwner={(seat) => void act(`owner:${seat}`, "/hand-over", named(seat))}
          onCloseRoom={() => void act("close", "/close")}
        />
      )}
      {running && me.isOwner && (
        <FixPickDialog
          open={dialog === "fix"}
          onClose={closeDialog}
          picks={picks}
          teams={settings.teams}
          teamNames={new Map(seats.map((seat) => [seat.seat, teamNameOf(seats, seat.seat)]))}
          initialPickNo={fixPickNo}
          onChangePlayer={(at) => startActing("change", at)}
          onRemove={(at) => void fix("remove", at)}
          onRewind={(at) => void fix("rewind", at)}
          busy={owner.busy === "remove" || owner.busy === "rewind" ? owner.busy : null}
          problem={owner.problem}
        />
      )}
      <TakeTeamDialog
        open={dialog === "take" && me.seat === null}
        onClose={() => setDialog(null)}
        teams={free.map((seat) => ({
          seat: seat.seat,
          teamName: teamNameOf(seats, seat.seat),
          players: picks.filter((pick) => pick.seat === seat.seat).length,
        }))}
        onTake={(seat) => void takeTeam(seat)}
        busySeat={taking}
        problem={takeProblem}
      />
      <NameDialog
        seat={nameFor}
        onClose={() => setNameFor(null)}
        onSubmit={(name) => {
          if (nameFor !== null) void takeTeam(nameFor, name);
        }}
        busy={taking !== null}
        error={nameProblem}
      />
      <AnnounceSettingsDialog
        open={dialog === "settings"}
        onClose={() => setDialog(null)}
        settings={announce}
        onChange={own.changeSettings}
      />
      </div>
    </CardHostProvider>
  );

  /** The name on screen goes along, so the server can refuse if the person changed. */
  function named(seat: number) {
    return { seat, displayName: seats.find((s) => s.seat === seat)?.displayName ?? "Someone" };
  }
}
