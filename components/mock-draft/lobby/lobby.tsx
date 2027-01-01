"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyLinkButton } from "@/components/copy-link-button";
import { Leader } from "@/components/league-blueprint/sheet";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { sentence } from "@/lib/mock-draft/announce-lines";
import { pickTimerWords } from "@/lib/mock-draft/clock-words";
import { offeredCpuModes } from "@/lib/mock-draft/cpu-modes";
import { getKind } from "@/lib/mock-draft/kinds";
import type { CpuPlan, RoomSettings, Seat } from "@/lib/mock-draft/types";
import { AnnouncerOutlet, useRoomAnnouncer } from "../room-announcer";
import { OrderFailedNotice } from "../setup/order-failed-notice";
import { lineupText } from "../setup/setup-form";
import { MaximizeButton } from "../room/maximize-button";
import { ThreeRrTag } from "../three-rr-tag";
import { NAME_BLOCKED, NAME_MISSING, NameDialog } from "./name-dialog";
import { PlanExplainer } from "./plan-select";
import { SeatRow, type SeatBusy, type SeatControl } from "./seat-row";

/**
 * The lobby of a room that has not started (design spec 4). It reads and writes
 * nothing: the room shell passes the room in and does each change from a
 * callback. It needs a RoomAnnouncerProvider above it.
 */

/** The heading of the chat slot. */
export const LOBBY_CHAT_ID = "md-lobby-chat";

/** False or a rejection means it did not happen. */
export type LobbyActionResult = void | boolean | { problem: string };

export type SeatClaimResult = "ok" | "taken" | "name_needed" | "name_blocked" | { problem: string };

export interface LobbyProps {
  settings: RoomSettings;
  /** Every team, in seat order. An open team is a computer team. */
  seats: readonly Seat[];
  /** The reader's team. Null with none. */
  mySeat: number | null;
  isOwner: boolean;
  /** The room owner's name, for "Waiting for ... to start." */
  ownerName: string | null;
  formatName: string;
  /** Null when rookie picks are off. */
  rookieClassYear: number | null;
  /** The full address of the room. */
  roomUrl: string;
  /** True when the reader's account has no name to show. */
  needsName: boolean;
  /** The address carried ?order=failed. */
  orderFailed?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  /** The chat section. Its heading has LOBBY_CHAT_ID. Left out when chat is off. */
  chat?: ReactNode;
  unreadChat?: number;
  onTakeSeat: (seat: number, displayName?: string) => Promise<SeatClaimResult>;
  onLeaveSeat: () => Promise<LobbyActionResult>;
  onSaveTeamName: (teamName: string) => Promise<LobbyActionResult>;
  /** Owner, order by hand: the team in `seat` goes to `to`. */
  onMoveSeat: (seat: number, to: number) => Promise<LobbyActionResult>;
  onPlanChange: (seat: number, plan: CpuPlan) => void | boolean | Promise<boolean | void>;
  onStart: () => Promise<LobbyActionResult>;
  /**
   * Owner: empties a seat, gives the room away, closes it. displayName is the
   * name the screen showed there, which the server checks. The lobby says an
   * opened team; the room's event lines say the new owner and the closing.
   */
  onOpenSeat: (seat: number, displayName: string) => Promise<LobbyActionResult>;
  onHandOver: (seat: number, displayName: string) => Promise<LobbyActionResult>;
  onCloseRoom: () => Promise<LobbyActionResult>;
  /** The setup steps with "Save settings", for the owner's dialog. */
  renderSettings?: (close: () => void) => ReactNode;
}

const FAILED = "That did not work. Try again.";
const TAKEN = "Someone just took that team. Pick another.";
const SHORT_SCREEN_PX = 480;
const WIDE_SCREEN = "(min-width: 1024px)";
const TEAM_CHANGED = "That team changed. Nothing was done.";

type Confirm = { action: "open" | "owner"; seat: number; name: string } | { action: "close" };

export function settingRows(
  settings: RoomSettings,
  formatName: string,
  rookieClassYear: number | null,
): { label: string; value: string }[] {
  const { teams, rookieRounds } = settings;
  return [
    { label: "Type", value: getKind(settings.draftKind)?.label ?? "Not available" },
    { label: "Format", value: formatName },
    { label: "Teams", value: String(teams) },
    { label: "Rounds", value: String(settings.rounds) },
    {
      label: "Order",
      value: { snake: "Snake", snake_3rr: "Snake with 3RR", linear: "Linear" }[settings.draftOrder],
    },
    { label: "Lineup", value: lineupText(settings.lineup) },
    { label: "Team order", value: settings.seatOrder === "manual" ? "By hand" : "Random" },
    { label: "Clock", value: pickTimerWords(settings.pickTimerSeconds) },
    { label: "Out of time", value: settings.cpuAutopick ? "Computer picks" : "Draft waits" },
    ...(settings.cpuAutopick
      ? [
          {
            label: "Computer speed",
            value: settings.cpuPickSpeedSeconds === 0 ? "Instant" : `${settings.cpuPickSpeedSeconds} seconds`,
          },
        ]
      : []),
    {
      label: "Rookie picks",
      value: !settings.rookiePicks
        ? "Left out"
        : `${teams * rookieRounds} picks${
            rookieClassYear === null ? "" : `, ${rookieClassYear} 1.01 to ${rookieRounds}.${teams}`
          }`,
    },
    { label: "Watching", value: settings.watch === "anyone" ? "Anyone with the link" : "Drafters only" },
    { label: "Chat", value: settings.chat ? "On" : "Off" },
  ];
}

interface Moved {
  name: string;
  seat: number;
}

const people = (seats: readonly Seat[], skip: number | null): Moved[] =>
  seats
    .filter((s) => s.occupant === "member" && s.seat !== skip)
    .map((s) => ({ name: s.displayName ?? "Someone", seat: s.seat }));

/**
 * What to say about people between two seat lists. A changed number is said as
 * a new number, never as a person joining or leaving.
 */
export function seatChangeLines(
  before: readonly Seat[],
  myBefore: number | null,
  after: readonly Seat[],
  myAfter: number | null,
): string[] {
  const gone = people(before, null);
  const stayed = people(after, null).filter((person) => {
    const at = gone.findIndex((was) => was.name === person.name && was.seat === person.seat);
    if (at < 0) return true;
    gone.splice(at, 1);
    return false;
  });
  // The reader is left out only after the unchanged rows, because their seat
  // number can arrive later than the list that shows them in it.
  const left = gone.filter((person) => person.seat !== myBefore);
  const fresh = stayed.filter((person) => person.seat !== myAfter);
  const lines: string[] = [];
  if (myBefore !== null && myAfter !== null && myBefore !== myAfter) lines.push(`You are now team ${myAfter}.`);
  for (const person of fresh) {
    const at = left.findIndex((was) => was.name === person.name);
    if (at >= 0) left.splice(at, 1);
    lines.push(sentence(`${person.name} ${at < 0 ? "took" : "is now"} team ${person.seat}`));
  }
  for (const person of left) lines.push(sentence(`${person.name} left team ${person.seat}`));
  return lines;
}

export function Lobby(props: LobbyProps) {
  const { settings, seats, mySeat, isOwner } = props;
  const announcer = useRoomAnnouncer();
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const teamsRef = useRef<HTMLHeadingElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<SeatBusy | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [starting, setStarting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState<{ seat: number; error: string | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  const [startProblem, setStartProblem] = useState<string | null>(null);
  const [closeProblem, setCloseProblem] = useState<string | null>(null);
  /** The reader's unsaved team name. Null shows the saved one. */
  const [typed, setTyped] = useState<string | null>(null);
  const sending = useRef(false);
  /** Set at once, as `starting` is still false for a second press before the next draw. */
  const startSent = useRef(false);
  /** Counts the times the start box was closed without a start. */
  const [declined, setDeclined] = useState(0);
  const answered = useRef(false);
  const dialogOpen = useRef(false);
  dialogOpen.current = naming !== null;
  /** The reader's own claim or leave, until the room shows it. */
  const pending = useRef<{ kind: "take" | "leave"; seat: number; pressed: HTMLElement | null } | null>(null);
  /** The owner's own Move and opened seat, so the change is not said twice. */
  const myMove = useRef<{ to: number; row: Seat } | null>(null);
  const myOpen = useRef<{ seat: number; name: string; pressed: HTMLElement | null } | null>(null);
  /** Set when the room was just given away with this button. */
  const [handedOver, setHandedOver] = useState<{ pressed: HTMLElement | null } | null>(null);
  /** The last team control that had focus. */
  const focused = useRef<{ element: HTMLElement; seat: number; control: string } | null>(null);
  const before = useRef({ seats, mySeat });

  const modes = offeredCpuModes(settings.draftKind, settings.formatSlug);
  const wait = !settings.cpuAutopick;
  const manual = settings.seatOrder === "manual";
  const openSeats = seats.filter((seat) => seat.occupant !== "member");
  const taken = seats.length - openSeats.length;
  const savedName = mySeat === null ? null : (seats.find((s) => s.seat === mySeat)?.teamName ?? "");
  const lastSaved = useRef(savedName);
  const teamName = typed ?? savedName ?? "";

  useEffect(() => {
    if (savedName === null || savedName === lastSaved.current) return;
    lastSaved.current = savedName;
    setTyped(null);
  }, [savedName]);

  /** The control itself, or the one inside the box that carries the marks. */
  const find = (seat: number, control: string) => {
    const box = rootRef.current?.querySelector<HTMLElement>(`[data-seat="${seat}"][data-control="${control}"]`) ?? null;
    return box?.querySelector<HTMLElement>("select") ?? box?.querySelector<HTMLElement>("button") ?? box;
  };

  /** True while focus has not gone anywhere the reader chose. */
  const focusIsLoose = (pressed: HTMLElement | null) => {
    const at = document.activeElement;
    return !at || at === document.body || at === pressed;
  };

  // The reader's own change: say it and focus the button that replaced theirs.
  useEffect(() => {
    const want = pending.current;
    if (!want || naming) return;
    // The owner may have moved the team before the read, so any number is theirs.
    const done = want.kind === "take" ? mySeat !== null : mySeat === null;
    if (!done) return;
    pending.current = null;
    const seat = mySeat ?? want.seat;
    if (focusIsLoose(want.pressed)) find(seat, want.kind === "take" ? "leave" : "take")?.focus();
    announcer.polite(want.kind === "take" ? `You have team ${seat}.` : `You left team ${seat}.`);
  }, [mySeat, naming, busy, announcer]);

  // A change to the list.
  useEffect(() => {
    const was = before.current;
    before.current = { seats, mySeat };
    if (was.seats === seats) return;
    // A claim of the reader's own that the room does not show as theirs yet.
    const claimed = pending.current?.kind === "take" ? pending.current.seat : null;
    let lines = seatChangeLines(was.seats, was.mySeat, seats, mySeat ?? claimed);

    const moved = myMove.current;
    const there = moved && seats.find((s) => s.seat === moved.to);
    if (moved && there?.occupant === moved.row.occupant && there.displayName === moved.row.displayName) {
      myMove.current = null;
      // move() says where the team went.
      const said = sentence(`${moved.row.displayName ?? "Someone"} is now team ${moved.to}`);
      lines = lines.filter((line) => line !== said && !line.startsWith("You are now team "));
    }

    const opened = myOpen.current;
    if (opened && seats.find((s) => s.seat === opened.seat)?.occupant !== "member") {
      myOpen.current = null;
      const left = sentence(`${opened.name} left team ${opened.seat}`);
      lines = lines.map((line) => (line === left ? `Team ${opened.seat} is open.` : line));
      if (focusIsLoose(opened.pressed)) find(opened.seat, "plan")?.focus();
    }

    if (lines.length > 0) announcer.polite(lines.join(" "));
  }, [seats, mySeat, announcer]);

  // A control that went from under focus must not leave it on the page body.
  useEffect(() => {
    const last = focused.current;
    if (!last || pending.current || naming || document.activeElement !== document.body) return;
    if (rootRef.current?.contains(last.element)) return;
    focused.current = null;
    const open = seats.filter((s) => s.occupant !== "member");
    let next: HTMLElement | null | undefined = null;
    if (mySeat !== null && ["leave", "team-name", "save-name"].includes(last.control)) {
      // The owner moved the reader's team: the same control in its new row.
      next = find(mySeat, last.control);
    } else if (last.control === "take" || last.control === "plan") {
      next = [...open.filter((s) => s.seat > last.seat), ...open].map((s) => find(s.seat, last.control)).find(Boolean);
    }
    (next ?? teamsRef.current)?.focus();
    // busy: a claim refused after the list changed is only settled then.
  }, [seats, mySeat, isOwner, manual, naming, confirm, busy]);

  // In an effect, so the confirm dialog has finished giving focus back.
  useEffect(() => {
    // The owner's buttons go with the room.
    if (handedOver && focusIsLoose(handedOver.pressed)) teamsRef.current?.focus();
  }, [handedOver]);

  useEffect(() => {
    if (nameProblem && mySeat !== null) find(mySeat, "team-name")?.focus();
    // Only a new refusal moves focus, never a later change of team number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameProblem]);

  // In an effect, so the box is gone and the page's own voice says it.
  useEffect(() => {
    if (declined > 0) announcer.polite("The draft has not started.");
  }, [declined, announcer]);

  // The person a confirm named has gone from that seat.
  const changed =
    confirm !== null &&
    confirm.action !== "close" &&
    seats.find((s) => s.seat === confirm.seat)?.displayName !== confirm.name;

  useEffect(() => {
    if (!changed) return;
    setConfirm(null);
    announcer.polite(TEAM_CHANGED);
  }, [changed, announcer]);

  // The sticky start bar must not cover what has focus (WCAG 2.4.11).
  useEffect(() => {
    if (!isOwner) return;
    const root = document.documentElement;
    const measure = () => {
      // On a wide or a very short screen the bar is part of the page, so it covers nothing.
      const inPage = window.innerHeight < SHORT_SCREEN_PX || window.matchMedia?.(WIDE_SCREEN).matches;
      const height = inPage ? 0 : (barRef.current?.offsetHeight ?? 0);
      root.style.scrollPaddingBottom = height ? `calc(var(--tab-bar-h, 0px) + ${height + 8}px)` : "";
      // Toasts stack above this, so they never cover "Start the draft".
      root.style.setProperty("--md-tray-h", `${height}px`);
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (barRef.current) observer?.observe(barRef.current);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      root.style.scrollPaddingBottom = "";
      root.style.setProperty("--md-tray-h", "0px");
    };
  }, [isOwner]);

  const fail = (words: string, show: (words: string | null) => void = setProblem) => {
    show(words);
    announcer.polite(words);
  };

  /** Runs one change and answers whether it happened. A refusal goes to `show`. */
  const run = async (
    action: () => Promise<LobbyActionResult>,
    show: (words: string | null) => void = setProblem,
  ): Promise<boolean> => {
    show(null);
    let result: LobbyActionResult;
    try {
      result = await action();
    } catch {
      result = { problem: FAILED };
    }
    if (result === false) result = { problem: FAILED };
    if (typeof result === "object" && result) {
      fail(result.problem, show);
      return false;
    }
    return true;
  };

  const claim = async (seat: number, displayName?: string) => {
    if (sending.current) return;
    sending.current = true;
    setProblem(null);
    setNaming((open) => (open ? { ...open, error: null } : open));
    pending.current = { kind: "take", seat, pressed: find(seat, "take") };
    setBusy({ control: "take", seat });
    let result: SeatClaimResult;
    try {
      result = await props.onTakeSeat(seat, displayName);
    } catch {
      result = { problem: FAILED };
    }
    sending.current = false;
    setBusy(null);
    if (result === "ok") return setNaming(null);
    pending.current = null;
    if (result === "taken") {
      setNaming(null);
      return fail(TAKEN);
    }
    const fromDialog = displayName !== undefined;
    if (result === "name_needed" && !fromDialog) return setNaming({ seat, error: null });
    const words = result === "name_needed" ? NAME_MISSING : result === "name_blocked" ? NAME_BLOCKED : result.problem;
    // A name dialog the reader closed stays closed.
    if (fromDialog && !dialogOpen.current) return fail(words);
    // The dialog shows and speaks its own error.
    if (fromDialog || result === "name_blocked") return setNaming({ seat, error: words });
    fail(words);
  };

  const take = (seat: number) => {
    if (sending.current) return;
    if (props.needsName) return setNaming({ seat, error: null });
    void claim(seat);
  };

  const leave = async (seat: number) => {
    if (sending.current) return;
    sending.current = true;
    pending.current = { kind: "leave", seat, pressed: find(seat, "leave") };
    setBusy({ control: "leave", seat });
    const done = await run(props.onLeaveSeat);
    if (done) setTyped(null);
    else pending.current = null;
    sending.current = false;
    setBusy(null);
  };

  const move = async (seat: number, direction: "up" | "down") => {
    if (sending.current) return;
    const row = seats.find((s) => s.seat === seat);
    if (!row) return;
    const name = row.occupant === "member" ? (row.displayName ?? `Team ${seat}`) : "The open team";
    const to = direction === "up" ? seat - 1 : seat + 1;
    if (to < 1 || to > seats.length) {
      announcer.polite(sentence(`${name} is already ${to < 1 ? "first" : "last"}`));
      return;
    }
    sending.current = true;
    setBusy({ control: direction, seat });
    const pressed = find(seat, direction);
    myMove.current = { to, row };
    const done = await run(() => props.onMoveSeat(seat, to));
    sending.current = false;
    setBusy(null);
    if (!done) {
      myMove.current = null;
      return;
    }
    // Only if the reader has not gone elsewhere in the meantime.
    if (focusIsLoose(pressed)) find(to, direction)?.focus();
    announcer.polite(sentence(`${name} is now team ${to}`));
  };

  const ask = (next: Confirm) => {
    if (sending.current) return;
    answered.current = false;
    setConfirm(next);
  };

  const askSeat = (action: "open" | "owner", seat: number) => {
    const name = seats.find((s) => s.seat === seat)?.displayName;
    ask({ action, seat, name: name ?? `Team ${seat}` });
  };

  const ownerChange = async (action: "open" | "owner", seat: number, name: string) => {
    if (sending.current) return;
    sending.current = true;
    const control: SeatControl = action === "open" ? "open" : "make-owner";
    const pressed = find(seat, control);
    if (action === "open") myOpen.current = { seat, name, pressed };
    setBusy({ control, seat });
    const done = await run(() =>
      action === "open" ? props.onOpenSeat(seat, name) : props.onHandOver(seat, name),
    );
    if (!done) myOpen.current = null;
    else if (action === "owner") setHandedOver({ pressed });
    sending.current = false;
    setBusy(null);
  };

  const closeRoom = async () => {
    if (closing) return;
    setClosing(true);
    await run(props.onCloseRoom, setCloseProblem);
    setClosing(false);
  };

  const confirmed = () => {
    if (!confirm || answered.current) return;
    answered.current = true;
    setConfirm(null);
    if (confirm.action === "close") void closeRoom();
    else void ownerChange(confirm.action, confirm.seat, confirm.name);
  };

  const saveName = async () => {
    if (savingName) return;
    setSavingName(true);
    const done = await run(() => props.onSaveTeamName(teamName.trim()), setNameProblem);
    setSavingName(false);
    if (done) announcer.polite("Team name saved.");
  };

  const start = async () => {
    if (startSent.current) return;
    startSent.current = true;
    setStarting(true);
    // Building the player list takes a few seconds.
    announcer.polite("Starting the draft.");
    await run(props.onStart, setStartProblem);
    startSent.current = false;
    setStarting(false);
  };

  const pressStart = () => {
    if (starting) return;
    if (openSeats.length > 0) setConfirming(true);
    else void start();
  };

  const tags = [
    props.formatName,
    `${settings.teams} teams`,
    `${settings.rounds} rounds`,
    ...(settings.rookiePicks ? ["Rookie picks"] : []),
  ];
  const openCount = openSeats.length === 1 ? "1 team is open." : `${openSeats.length} teams are open.`;
  const openThem = openSeats.length === 1 ? "it" : "them";
  const h2 = "ss-display border-b border-line pb-2 text-[32px] text-ink sm:text-[40px]";

  return (
    <div
      ref={rootRef}
      className={`space-y-8 room-max:mx-auto room-max:max-w-wide ${isOwner ? "pb-[var(--md-tray-h,0px)]" : ""}`}
      onFocus={(event) => {
        const element = event.target as HTMLElement;
        if (!rootRef.current?.contains(element)) return;
        // The marks are on the control, or on a box around it.
        let box: HTMLElement | null = element;
        while (box && box !== rootRef.current && !box.getAttribute("data-control")) {
          box = box.parentNode as HTMLElement | null;
        }
        const control = box?.getAttribute("data-control");
        focused.current =
          box && control ? { element, control, seat: Number(box.getAttribute("data-seat")) } : null;
      }}
    >
      {props.orderFailed && <OrderFailedNotice />}
      <header className="pt-4 sm:pt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-4">
        <div className="min-w-0">
          <p className="ss-kicker">Mock draft, not started</p>
          <h1 ref={props.headingRef} tabIndex={-1} className="ss-display mt-2 break-words text-[30px] sm:text-[44px]">
            {settings.roomName}
          </h1>
          <ul role="list" className="mt-3 flex flex-wrap items-center gap-2">
            {tags.map((tag) => (
              <li key={tag}>
                <span className="ss-tag ss-tag-wash">{tag}</span>
              </li>
            ))}
            {settings.draftOrder === "snake_3rr" && (
              <li>
                <ThreeRrTag explain />
              </li>
            )}
          </ul>
          <p className="mt-3 text-sm text-ink-muted">
            {`${taken} of ${seats.length} teams taken. ${
              wait ? "The room owner picks for empty teams." : "Empty teams are drafted by the computer."
            }`}
          </p>
          {props.chat && (
            <button
              type="button"
              className="ss-btn ss-btn-outline ss-btn-sm mt-3"
              onClick={() => document.getElementById(LOBBY_CHAT_ID)?.focus()}
            >
              {props.unreadChat ? `Go to chat, ${props.unreadChat} new` : "Go to chat"}
            </button>
          )}
        </div>
        <MaximizeButton />
      </header>

      {isOwner ? (
        // A block here on a wide screen. On a phone it stays at the foot of the screen, and
        // the page has that much room under it.
        <div
          ref={barRef}
          className="band z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[var(--tab-bar-h,0px)] sm:px-6 [@media(max-height:479px)]:!static"
        >
          <p className="ss-display text-2xl text-ink">{starting ? "Setting up the draft." : "Ready when you are."}</p>
          <button
            type="button"
            className="ss-btn ss-btn-lamp"
            aria-disabled={starting ? true : undefined}
            aria-describedby={startProblem ? `${id}-start-problem` : undefined}
            onClick={pressStart}
          >
            {starting ? "Starting" : "Start the draft"}
          </button>
          {startProblem && (
            <p id={`${id}-start-problem`} className="w-full border-l-4 border-flare-ink pl-3 text-sm text-ink">
              {startProblem}
            </p>
          )}
        </div>
      ) : (
        <p className="border-y border-line py-4 text-ink">
          {sentence(`Waiting for ${props.ownerName ?? "the room owner"} to start`)}
        </p>
      )}

      <section aria-labelledby={`${id}-invite`} className="band space-y-3 p-6">
        <h2 id={`${id}-invite`} className="ss-display text-[32px] text-ink">
          Invite people
        </h2>
        <p className="text-sm text-ink">Send this link. They need a free account to join.</p>
        <div>
          <label className="ss-field-label" htmlFor={`${id}-link`}>
            Room link
          </label>
          <input
            id={`${id}-link`}
            type="text"
            readOnly
            className="ss-field ss-fig"
            value={props.roomUrl}
            onFocus={(event) => event.target.select()}
          />
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <CopyLinkButton href={props.roomUrl} size="lg" label="Copy link" ariaLabel="Copy link to this room" />
        </div>
      </section>

      <section aria-labelledby={`${id}-teams`} className="space-y-3">
        <h2 id={`${id}-teams`} ref={teamsRef} tabIndex={-1} className={h2}>
          Teams
        </h2>
        {!manual && (
          <p className="text-sm text-ink-muted">
            The order is shuffled when the draft starts. These numbers will change.
          </p>
        )}
        <PlanExplainer modes={modes} />
        {mySeat !== null && openSeats.length > 0 && (
          <p className="text-sm text-ink-muted">To switch teams, leave yours first.</p>
        )}
        {problem && <p className="border-l-4 border-flare-ink pl-3 text-sm text-ink">{problem}</p>}
        <ol role="list" className="lg:grid lg:grid-cols-2 lg:gap-x-10">
          {seats.map((seat, index) => (
            <SeatRow
              key={seat.seat}
              seat={seat}
              mine={seat.seat === mySeat}
              canTake={mySeat === null}
              firstOpen={mySeat === null && seat.seat === openSeats[0]?.seat}
              wait={wait}
              isOwner={isOwner}
              canMove={isOwner && manual}
              first={index === 0}
              last={index === seats.length - 1}
              busy={busy}
              onTake={take}
              onLeave={(n) => void leave(n)}
              onMove={(n, direction) => void move(n, direction)}
              modes={modes}
              onPlanChange={props.onPlanChange}
              teamName={teamName}
              onTeamNameChange={(name) => {
                setTyped(name);
                setNameProblem(null);
              }}
              onSaveTeamName={() => void saveName()}
              savingName={savingName}
              nameProblem={nameProblem}
              onOpenSeat={isOwner ? (n) => askSeat("open", n) : undefined}
              onHandOver={isOwner ? (n) => askSeat("owner", n) : undefined}
            />
          ))}
        </ol>
      </section>

      {props.chat}

      <section aria-labelledby={`${id}-settings`} className="space-y-3">
        <h2 id={`${id}-settings`} className={h2}>
          Room settings
        </h2>
        <dl className="max-w-xl">
          {settingRows(settings, props.formatName, props.rookieClassYear).map((row) => (
            <Leader key={row.label} label={row.label}>
              {row.value}
            </Leader>
          ))}
        </dl>
        {isOwner && props.renderSettings && (
          <button
            type="button"
            className="ss-btn ss-btn-outline"
            aria-haspopup="dialog"
            onClick={() => setEditing(true)}
          >
            Change settings
          </button>
        )}
        {isOwner && (
          <div>
            <button
              type="button"
              className="ss-btn ss-btn-outline ss-btn-sm !text-flare-ink"
              aria-haspopup="dialog"
              aria-describedby={closeProblem ? `${id}-close-problem` : undefined}
              onClick={() => ask({ action: "close" })}
            >
              {closing ? "Saving" : "Close the room"}
            </button>
            {closeProblem && (
              <p id={`${id}-close-problem`} className="mt-1 border-l-4 border-flare-ink pl-3 text-sm text-ink">
                {closeProblem}
              </p>
            )}
          </div>
        )}
      </section>

      {confirming && (
        <ConfirmDialog
          title="Start the draft?"
          description={
            openSeats.length === 0
              ? "Every team is taken."
              : wait
                ? `${openCount} You will pick for ${openThem}.`
                : `${openCount} The computer will draft ${openThem}.`
          }
          confirmLabel="Start"
          cancelLabel="Wait"
          focusCancel
          announcer={<AnnouncerOutlet />}
          onConfirm={() => {
            setConfirming(false);
            void start();
          }}
          onCancel={() => {
            setConfirming(false);
            setDeclined((times) => times + 1);
          }}
        />
      )}

      {isOwner && confirm && !changed && (
        <ConfirmDialog
          tone="danger"
          focusCancel
          announcer={<AnnouncerOutlet />}
          title={
            confirm.action === "close"
              ? "Close the room?"
              : confirm.action === "open"
                ? `Remove ${confirm.name} from the room?`
                : `Make ${confirm.name} the room owner?`
          }
          description={
            confirm.action === "close"
              ? "The draft ends for everyone and there are no results."
              : confirm.action === "owner"
                ? "You lose these controls."
                : `This removes ${confirm.name} from the room permanently. They cannot come back, even with the link. ${
                    wait ? "You pick for the team if nobody takes it." : "The computer takes over the team."
                  }`
          }
          confirmLabel={
            confirm.action === "close"
              ? "Close the room"
              : confirm.action === "open"
                ? `Remove ${confirm.name}`
                : "Make owner"
          }
          onCancel={() => setConfirm(null)}
          onConfirm={confirmed}
        />
      )}

      <NameDialog
        seat={naming?.seat ?? null}
        error={naming?.error ?? null}
        busy={busy?.control === "take"}
        onClose={() => setNaming(null)}
        onSubmit={(name) => {
          if (naming) void claim(naming.seat, name);
        }}
      />

      {props.renderSettings && (
        <SlideUpDialog
          open={editing}
          onClose={() => setEditing(false)}
          label="Change settings"
          title="Change settings"
        >
          <AnnouncerOutlet />
          {editing && props.renderSettings(() => setEditing(false))}
        </SlideUpDialog>
      )}
    </div>
  );
}
