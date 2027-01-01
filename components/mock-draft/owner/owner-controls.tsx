"use client";

import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AdminSwitch } from "@/components/admin/admin-controls";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { MemberName } from "@/components/member-name";
import { AnnouncerOutlet, useRoomAnnouncer } from "@/components/mock-draft/room-announcer";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { pickTimerWords } from "@/lib/mock-draft/clock-words";
import {
  CPU_SPEED_OPTIONS,
  PICK_TIMER_OPTIONS,
  type CpuPickSpeedSeconds,
  type LiveSettings,
  type PickTimerSeconds,
} from "@/lib/mock-draft/types";
import type { MemberBadge } from "@/lib/permissions/badge-styles";

export interface OwnerControlsTeam {
  seat: number;
  teamName: string;
  /** Null for a computer team. */
  memberName: string | null;
  badge: MemberBadge | null;
  autopick: boolean;
  /** The room owner's own team. */
  isOwnerSeat: boolean;
}

/** The request that is running, so its button can say so. */
export type OwnerBusy =
  | "pause"
  | "restart"
  | "computer_pick"
  | "undo"
  | "close"
  | "settings"
  | `autopick:${number}`
  | `open:${number}`
  | `owner:${number}`;

export interface OwnerControlsProps {
  open: boolean;
  onClose: () => void;
  /** False for a manage_rooms member: only Pause, Resume and Close. */
  isOwner: boolean;
  status: "live" | "paused";
  onClockTeamName: string;
  /**
   * The pick made last, which is not always the highest number, or null before
   * the first pick.
   */
  lastPick: { pickNo: number; name: string } | null;
  settings: LiveSettings;
  teams: readonly OwnerControlsTeam[];
  busy?: OwnerBusy | null;
  /**
   * "That did not work. Nothing changed." or null. Cleared when a request starts
   * and set no later than `busy` is cleared, or a failure is called a success.
   */
  problem?: string | null;
  onPause: () => void;
  onResume: () => void;
  onRestartClock: () => void;
  onChangeSettings: (change: Partial<LiveSettings>) => void;
  /** The shell closes this and shows the acting banner. */
  onPickForTeam: () => void;
  onComputerPick: () => void;
  /** The pick number the screen named, so the server can refuse a newer one. */
  onUndoLast: (pickNo: number) => void;
  /** The shell opens FixPickDialog. */
  onChooseFix: () => void;
  onSetAutopick: (seat: number, on: boolean) => void;
  onOpenSeat: (seat: number) => void;
  onMakeOwner: (seat: number) => void;
  onCloseRoom: () => void;
}

const BUTTON = "ss-btn ss-btn-outline ss-btn-sm";
const PAUSED_REASON = "The draft is paused. Press Resume first.";
const NO_PICKS = "No picks have been made yet.";
const NOTHING_CHANGED = "Nothing has changed.";
const TEAM_CHANGED = "That team changed. Nothing was done.";
const CLOCK_RESTARTED = "The clock was restarted.";

type Confirm = { action: "open" | "owner"; seat: number; memberName: string } | { action: "close" };

/** The settings in `draft` that differ from the saved ones. */
function changedSettings(draft: LiveSettings, saved: LiveSettings): Partial<LiveSettings> {
  const change: Partial<LiveSettings> = {};
  if (draft.pickTimerSeconds !== saved.pickTimerSeconds) change.pickTimerSeconds = draft.pickTimerSeconds;
  if (draft.cpuAutopick !== saved.cpuAutopick) change.cpuAutopick = draft.cpuAutopick;
  if (draft.cpuPickSpeedSeconds !== saved.cpuPickSpeedSeconds) {
    change.cpuPickSpeedSeconds = draft.cpuPickSpeedSeconds;
  }
  return change;
}

/** True while the seat is still held by the person a confirm named. */
const stillThere = (teams: readonly OwnerControlsTeam[], asked: { seat: number; memberName: string }) =>
  teams.find((team) => team.seat === asked.seat)?.memberName === asked.memberName;

const speedWords = (seconds: number) => (seconds === 0 ? "Instant" : `${seconds} seconds`);

const RUN_OUT = [
  { auto: true, title: "Autopick", help: "The computer picks for anyone out of time, and for empty teams" },
  { auto: false, title: "Wait", help: "Nobody is picked for. You pick for empty teams" },
];

/** A button with its one line of help. A reason makes it unusable for now. */
function Row({
  id,
  label,
  help,
  reason = null,
  onPress,
  tone = BUTTON,
}: {
  id: string;
  label: string;
  help?: string;
  reason?: string | null;
  onPress: () => void;
  tone?: string;
}): ReactNode {
  // A reason the help already gives is not written a second time.
  const why = reason && reason !== help ? reason : null;
  const describedBy = [help && id, why && `${id}-why`].filter(Boolean).join(" ");
  return (
    <div className="border-b border-line-soft py-3">
      <button
        type="button"
        className={tone}
        aria-disabled={reason ? true : undefined}
        aria-describedby={describedBy || undefined}
        onClick={onPress}
      >
        {label}
      </button>
      {help && (
        <p id={id} className="mt-1 text-sm text-ink-muted">
          {help}
        </p>
      )}
      {why && (
        <p id={`${id}-why`} className="mt-1 text-sm text-ink-muted">
          {why}
        </p>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <h3 className="ss-display border-b border-line pb-3 text-2xl text-ink">{title}</h3>
      {children}
    </div>
  );
}

export function OwnerControls(props: OwnerControlsProps) {
  const { open, onClose, isOwner, status, settings, teams, busy = null, problem = null } = props;
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const announcer = useRoomAnnouncer();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const paused = status === "paused";
  const people = teams.flatMap((team) => (team.memberName === null ? [] : [{ ...team, memberName: team.memberName }]));
  const computers = teams.length - people.length;
  // ConfirmDialog calls back late and takes a second press, so one answer counts.
  const answered = useRef(false);
  const teamsNow = useRef(teams);
  teamsNow.current = teams;
  const ask = (next: Confirm) => {
    answered.current = false;
    setConfirm(next);
  };

  // The selects and tiles edit a draft, so arrow keys send nothing. Each value
  // is taken from the room again when the block appears or a save changes it.
  const [draft, setDraft] = useState<LiveSettings>(settings);
  const { pickTimerSeconds, cpuAutopick, cpuPickSpeedSeconds } = settings;
  useEffect(() => setDraft((last) => ({ ...last, pickTimerSeconds })), [open, paused, pickTimerSeconds]);
  useEffect(() => setDraft((last) => ({ ...last, cpuAutopick })), [open, paused, cpuAutopick]);
  useEffect(() => setDraft((last) => ({ ...last, cpuPickSpeedSeconds })), [open, paused, cpuPickSpeedSeconds]);
  const change = changedSettings(draft, settings);
  const saveReason = Object.keys(change).length === 0 ? NOTHING_CHANGED : null;

  // A restart, a settings save and a removed person have no line of their own from the room.
  const wasBusy = useRef(busy);
  const timerSent = useRef(false);
  const removed = useRef("");
  useEffect(() => {
    const before = wasBusy.current;
    wasBusy.current = busy;
    if (before === busy || problem) return;
    if (before === "restart") announcer.polite(CLOCK_RESTARTED);
    // A timer change has its own event line.
    else if (before === "settings" && !timerSent.current) announcer.polite("Saved.");
    else if (before?.startsWith("open:")) announcer.polite(`${removed.current} was removed from the room.`);
  }, [busy, problem, announcer]);

  useEffect(() => {
    if (!open) setConfirm(null);
  }, [open]);

  // A change made here can take away the button that made it.
  useEffect(() => {
    if (open && document.activeElement === document.body) headingRef.current?.focus();
  }, [open, isOwner, status, teams]);

  /** Runs a press, or says why it cannot run. Nothing runs while a request does. */
  const press = (run: () => void, reason: string | null = null) => () => {
    if (reason) announcer.polite(reason);
    else if (busy) announcer.polite("Saving.");
    else run();
  };
  const label = (key: OwnerBusy, text: string) => (busy === key ? "Saving" : text);

  const restartReason = settings.pickTimerSeconds === null ? "This room has no timer." : null;
  const pickReason = paused ? PAUSED_REASON : null;
  const lastPick = props.lastPick;
  const undoReason = lastPick === null ? NO_PICKS : null;

  const moved = confirm !== null && confirm.action !== "close" && !stillThere(teams, confirm);
  const who = confirm && confirm.action !== "close" ? confirm.memberName : "";

  useEffect(() => {
    if (!moved) return;
    setConfirm(null);
    announcer.polite(TEAM_CHANGED);
  }, [moved, announcer]);

  return (
    <>
      <SlideUpDialog open={open} onClose={onClose} label="Room controls" title="Room controls" titleRef={headingRef}>
        <AnnouncerOutlet />
        {problem && <p className="mt-3 border-l-4 border-flare-ink pl-3 text-sm text-ink">{problem}</p>}

        <Block title="Clock">
          <Row
            id={`${id}-pause`}
            label={label("pause", paused ? "Resume" : "Pause")}
            onPress={press(paused ? props.onResume : props.onPause)}
          />
          {isOwner && (
            <>
              <Row
                id={`${id}-restart`}
                label={label("restart", "Restart this pick's clock")}
                help={`Gives ${props.onClockTeamName} the full time again.`}
                reason={restartReason}
                onPress={press(props.onRestartClock, restartReason)}
              />
              {paused ? (
                <div className="space-y-4 py-3">
                  <div>
                    <label htmlFor={`${id}-timer`} className="ss-field-label">
                      Time per pick
                    </label>
                    <select
                      id={`${id}-timer`}
                      className="ss-field"
                      value={String(draft.pickTimerSeconds)}
                      onChange={(event) => {
                        const value = event.target.value;
                        const seconds = value === "null" ? null : (Number(value) as PickTimerSeconds);
                        setDraft((last) => ({ ...last, pickTimerSeconds: seconds }));
                      }}
                    >
                      {PICK_TIMER_OPTIONS.map((seconds) => (
                        <option key={String(seconds)} value={String(seconds)}>
                          {pickTimerWords(seconds)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <fieldset>
                    <legend className="text-[15px] font-bold">When time runs out</legend>
                    <div className="mt-2 grid grid-cols-2 gap-2.5">
                      {RUN_OUT.map((choice) => {
                        const chosen = draft.cpuAutopick === choice.auto;
                        const helpId = `${id}-runout-${choice.title}`;
                        return (
                          <label
                            key={choice.title}
                            className={`relative flex min-h-[76px] cursor-pointer flex-col justify-center gap-0.5 border-2 px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                              chosen ? "border-on-lamp bg-lamp text-on-lamp" : "border-line hover:bg-wash"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`${id}-runout`}
                              className="sr-only"
                              checked={chosen}
                              aria-label={choice.title}
                              aria-describedby={helpId}
                              onChange={() => setDraft((last) => ({ ...last, cpuAutopick: choice.auto }))}
                            />
                            {chosen && <Check aria-hidden="true" className="absolute right-2 top-2 h-4 w-4" />}
                            <span className="ss-display text-2xl">{choice.title}</span>
                            <span id={helpId} className={`text-[13px] ${chosen ? "text-on-lamp" : "text-ink-muted"}`}>
                              {choice.help}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                  {draft.cpuAutopick && (
                    <div>
                      <label htmlFor={`${id}-speed`} className="ss-field-label">
                        Computer speed
                      </label>
                      <select
                        id={`${id}-speed`}
                        className="ss-field"
                        value={String(draft.cpuPickSpeedSeconds)}
                        onChange={(event) => {
                          const seconds = Number(event.target.value) as CpuPickSpeedSeconds;
                          setDraft((last) => ({ ...last, cpuPickSpeedSeconds: seconds }));
                        }}
                      >
                        {CPU_SPEED_OPTIONS.map((seconds) => (
                          <option key={seconds} value={String(seconds)}>
                            {speedWords(seconds)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <Row
                    id={`${id}-save`}
                    label={label("settings", "Save clock settings")}
                    reason={saveReason}
                    onPress={press(() => {
                      timerSent.current = change.pickTimerSeconds !== undefined;
                      props.onChangeSettings(change);
                    }, saveReason)}
                  />
                </div>
              ) : (
                <div className="space-y-1 py-3 text-sm">
                  <p>{`Time per pick: ${pickTimerWords(settings.pickTimerSeconds)}`}</p>
                  <p>{`When time runs out: ${settings.cpuAutopick ? "Autopick" : "Wait"}`}</p>
                  {settings.cpuAutopick && <p>{`Computer speed: ${speedWords(settings.cpuPickSpeedSeconds)}`}</p>}
                  <p className="text-ink-muted">Pause the draft to change these.</p>
                </div>
              )}
            </>
          )}
        </Block>

        {isOwner && (
          <>
            <Block title="This pick">
              <p className="pt-3 text-sm text-ink-muted">Only the team on the clock can be picked for.</p>
              <Row
                id={`${id}-pickfor`}
                label={`Pick for ${props.onClockTeamName}`}
                help="You choose the player."
                reason={pickReason}
                onPress={press(props.onPickForTeam, pickReason)}
              />
              <Row
                id={`${id}-computer`}
                label={label("computer_pick", "Let the computer pick")}
                help={`Picks for ${props.onClockTeamName} now.`}
                reason={pickReason}
                onPress={press(props.onComputerPick, pickReason)}
              />
            </Block>

            <Block title="Fix a pick">
              <Row
                id={`${id}-undo`}
                label={label("undo", "Undo last pick")}
                help={lastPick === null ? NO_PICKS : `${lastPick.name} goes back to the list.`}
                reason={undoReason}
                onPress={press(() => lastPick && props.onUndoLast(lastPick.pickNo), undoReason)}
              />
              <Row
                id={`${id}-fix`}
                label="Choose a pick to fix"
                reason={undoReason}
                onPress={press(props.onChooseFix, undoReason)}
              />
            </Block>

            <Block title="Teams">
              <ul role="list">
                {people.map((team) => {
                  const person = team.memberName;
                  return (
                    <li key={team.seat} className="border-b border-line-soft py-3">
                      <p className="break-words">
                        {person === team.teamName ? (
                          <MemberName name={person} badge={team.badge} />
                        ) : (
                          <>
                            <span className="font-bold">{team.teamName}</span>
                            {", "}
                            <MemberName name={person} badge={team.badge} />
                          </>
                        )}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span aria-hidden="true" className="text-sm">
                          {label(`autopick:${team.seat}`, "Autopick")}
                        </span>
                        <AdminSwitch
                          label={`Autopick for ${person}`}
                          checked={team.autopick}
                          onChange={(on) => press(() => props.onSetAutopick(team.seat, on))()}
                        />
                        {!team.isOwnerSeat && (
                          <>
                            <button
                              type="button"
                              className={BUTTON}
                              aria-describedby={`${id}-open-${team.seat}`}
                              onClick={press(() => ask({ action: "open", seat: team.seat, memberName: person }))}
                            >
                              {label(`open:${team.seat}`, "Remove from room")}
                              <span className="sr-only">{`: ${person}`}</span>
                            </button>
                            <button
                              type="button"
                              className={BUTTON}
                              onClick={press(() => ask({ action: "owner", seat: team.seat, memberName: person }))}
                            >
                              {label(`owner:${team.seat}`, "Make room owner")}
                              <span className="sr-only">{`: ${person}`}</span>
                            </button>
                          </>
                        )}
                      </div>
                      {!team.isOwnerSeat && (
                        <p id={`${id}-open-${team.seat}`} className="mt-1 text-sm text-ink-muted">
                          {`Removes ${person} from the room permanently. The computer takes over the team.`}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
              {computers > 0 && (
                <p className="pt-3 text-sm text-ink-muted">
                  {`${computers} computer ${computers === 1 ? "team" : "teams"}`}
                </p>
              )}
            </Block>
          </>
        )}

        <Block title="Room">
          <Row
            id={`${id}-close`}
            label={label("close", "Close the room")}
            tone="ss-btn ss-btn-outline ss-btn-sm !text-flare-ink"
            onPress={press(() => ask({ action: "close" }))}
          />
        </Block>
      </SlideUpDialog>

      {open && confirm && !moved && (
        <ConfirmDialog
          tone="danger"
          focusCancel
          announcer={<AnnouncerOutlet />}
          title={
            confirm.action === "close"
              ? "Close the room?"
              : confirm.action === "open"
                ? `Remove ${who} from the room?`
                : `Make ${who} the room owner?`
          }
          description={
            confirm.action === "close"
              ? "The draft ends for everyone and there are no results."
              : confirm.action === "open"
                ? `This removes ${who} from the room permanently. They cannot come back, even with the link. The computer takes over the team.`
                : "You lose these controls."
          }
          confirmLabel={
            confirm.action === "close"
              ? "Close the room"
              : confirm.action === "open"
                ? `Remove ${who}`
                : "Make owner"
          }
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (answered.current) return;
            answered.current = true;
            setConfirm(null);
            // The seat may have changed hands since the button was pressed.
            if (confirm.action !== "close" && !stillThere(teamsNow.current, confirm)) return;
            if (confirm.action === "close") props.onCloseRoom();
            else if (confirm.action === "open") {
              removed.current = confirm.memberName;
              props.onOpenSeat(confirm.seat);
            }
            else props.onMakeOwner(confirm.seat);
          }}
        />
      )}
    </>
  );
}
