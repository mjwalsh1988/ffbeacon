"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { pickLabel } from "@/lib/mock-draft/order";
import type { CpuPlan } from "@/lib/mock-draft/types";
import { wantArrivalFocus } from "../arrival-focus";
import { PlanTag } from "../plan-tag";
import { useHeldHeight } from "../use-held-height";
import { clockDigits, useCountdown, type CountdownInput } from "./use-countdown";

export interface OnClockTeam {
  teamName: string;
  /** The person's public name. Null for a computer or empty team. */
  memberName: string | null;
  /** "empty" is a team nobody holds while "When time runs out" is Wait. */
  kind: "member" | "computer" | "empty";
  isMe: boolean;
  /** A computer team's mode. */
  cpuPlan?: CpuPlan | null;
  /** A member the computer is picking for. */
  autopick: boolean;
}

export interface ClockBandProps extends CountdownInput {
  status: "live" | "paused" | "complete";
  /** The pick being made. Null once the draft is finished. */
  pickNo: number | null;
  teams: number;
  totalPicks: number;
  onClock: OnClockTeam | null;
  isOwner: boolean;
  /** The reader's wait, from picksUntilSeat. Null for a watcher. */
  mine: { picksUntil: number | null } | null;
  pickTimerSeconds: number | null;
  /** True when "When time runs out" is Autopick. */
  cpuAutopick: boolean;
  /** Seconds a computer pick takes. 0 is Instant. */
  cpuPickSpeedSeconds: number;
  /** The room paused itself because nobody was here. */
  pausedAutomatically: boolean;
  resultsHref: string;
  /** Under the message: the next picks, or the reader's whole lineup once it is finished. */
  path?: ReactNode;
  /** Hangs from the band's lower edge and over the page, such as the moment after a pick. */
  below?: ReactNode;
  /** Lies over the whole band, such as the start of the draft. */
  over?: ReactNode;
}

/** The id the shell moves focus to when the draft finishes (design spec 13.5). */
export const SEE_RESULTS_LINK_ID = "md-see-results";

function waitWords(mine: ClockBandProps["mine"]): string {
  if (!mine) return "";
  if (mine.picksUntil === null) return " You have no picks left.";
  if (mine.picksUntil === 0) return "";
  return mine.picksUntil === 1 ? " You pick next." : ` You pick in ${mine.picksUntil} picks.`;
}

function words(props: ClockBandProps, ranOut: boolean): { message: string; line: string } {
  const { status, pickNo, teams, onClock, isOwner } = props;
  if (status === "complete") {
    return { message: "That is the draft", line: `All ${props.totalPicks} picks are in.` };
  }
  if (!onClock || pickNo === null) return { message: "Waiting for the next pick", line: "" };
  const who = onClock.memberName ?? onClock.teamName;
  if (status === "paused") {
    const resumes = !onClock.isMe
      ? `${who} picks when it resumes.`
      : props.cpuAutopick && onClock.autopick
        ? "Autopick picks for you when it resumes."
        : "You pick when it resumes.";
    return {
      message: "Draft paused",
      line: props.pausedAutomatically
        ? "Paused because nobody was here."
        : onClock.kind === "empty"
          ? `${isOwner ? "You pick" : "The room owner picks"} for ${onClock.teamName} when it resumes.`
          : resumes,
    };
  }
  if (ranOut) {
    return onClock.isMe
      ? { message: "You are out of time", line: "The draft waits for your pick." }
      : { message: `${who} is out of time`, line: "The draft waits for this pick." };
  }
  const { round, pickInRound } = pickLabel(pickNo, teams);
  const full = `Round ${round}, pick ${pickInRound}. Pick ${pickNo} overall.`;
  if (onClock.isMe) return { message: "You are on the clock", line: full };
  const message = `${onClock.teamName} is on the clock`;
  if (onClock.kind === "empty") {
    const picker = isOwner ? "You pick for them." : "The room owner picks for them.";
    return { message, line: `${picker} Pick ${pickNo} overall.` };
  }
  return { message, line: `${full}${waitWords(props.mine)}` };
}

/** The clock turns flare for this long at the end of a person's pick. */
const LAST_MS = 10_000;

/** Writes the band's height for the sticky parts below and for focus scrolling. */
function useBandHeight() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      // Under 480 px of height the band is not sticky, so it covers nothing.
      const isStatic = window.matchMedia?.("(max-height: 479px)").matches;
      root.style.setProperty("--md-band-h", `${isStatic ? 0 : (ref.current?.offsetHeight ?? 0)}px`);
    };
    root.style.scrollPaddingTop = "calc(var(--md-band-h) + var(--md-links-h, 0px) + 8px)";
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (ref.current) observer?.observe(ref.current);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      root.style.scrollPaddingTop = "";
      root.style.setProperty("--md-band-h", "0px");
    };
  }, []);
  return ref;
}

export function ClockBand(props: ClockBandProps) {
  const { status, pickNo, onClock, pickTimerSeconds, cpuAutopick, cpuPickSpeedSeconds } = props;
  const ref = useBandHeight();
  const holdMessage = useHeldHeight();
  const holdLine = useHeldHeight();
  // Each status reads only its own time, so a value left behind is ignored.
  const msLeft = useCountdown({
    deadlineAt: status === "live" ? props.deadlineAt : null,
    pausedRemainingMs: status === "paused" ? props.pausedRemainingMs : null,
    serverOffsetMs: props.serverOffsetMs,
  });
  const complete = status === "complete";
  // With Wait on, the engine clears the deadline once a member's time is gone.
  const ranOut =
    !complete &&
    !cpuAutopick &&
    onClock?.kind === "member" &&
    pickTimerSeconds !== null &&
    (msLeft === null || msLeft === 0);
  const { message, line } = words(props, ranOut);
  const timeLeft = ranOut ? 0 : msLeft;
  const computer = !complete && onClock?.kind === "computer";
  const computerClock = cpuAutopick && Boolean(onClock && (onClock.kind === "computer" || onClock.autopick));
  const fullSeconds = computerClock ? cpuPickSpeedSeconds : pickTimerSeconds;
  // A computer pick never shows a zero clock: it is picking, or the draft is paused.
  const spent = computerClock && (cpuPickSpeedSeconds === 0 || !timeLeft);
  const picking = !complete && spent && status === "live";
  const digits = !spent && timeLeft !== null;
  /** A team nobody holds waits for the owner, although this room has a timer. */
  const noLimit = status === "live" && !digits && !picking && onClock?.kind === "empty" && pickTimerSeconds !== null;
  const waiting = !complete && (!onClock || pickNo === null);
  const myTurn = status === "live" && Boolean(onClock?.isMe);
  // Not for a timer so short that it would be red from the start.
  const ending =
    status === "live" &&
    !computerClock &&
    timeLeft !== null &&
    timeLeft <= LAST_MS &&
    (pickTimerSeconds ?? 0) * 1000 > LAST_MS;
  const share =
    timeLeft === null || !fullSeconds
      ? null
      : Math.min(1, Math.max(0, timeLeft / (fullSeconds * 1000)));

  return (
    <section
      ref={ref}
      aria-label="On the clock"
      className={`${complete ? "ss-row-mine" : "band"} sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 px-4 py-3 sm:px-6 sm:py-4 room-max:!py-2 [@media(max-height:479px)]:relative${
        myTurn ? ` border-l-8 ${ending ? "border-flare-ink" : "border-lamp"}` : ""
      }`}
    >
      {/* The edge as well as the digits, and no motion. The reader's own turn has an edge already. */}
      {ending && !myTurn && (
        <span aria-hidden="true" data-clock-edge="" className="absolute inset-y-0 left-0 w-2 bg-flare-ink" />
      )}
      {myTurn && (
        <span key={`turn-${pickNo}`} aria-hidden="true" className="ls-flash pointer-events-none absolute inset-0 bg-lamp" />
      )}
      {/* The words keep their height from pick to pick, and so does everything under the band. */}
      <div className="col-start-1 row-start-1 flex min-w-0 items-start gap-3">
        <span
          // A new key on a new pick starts the pulse again.
          key={pickNo === null ? "pulse-none" : `pulse-${pickNo}`}
          aria-hidden="true"
          className={`mt-1.5 h-3.5 w-3.5 shrink-0 ${
            status === "paused"
              ? "bg-violet-ink"
              : "bg-lamp motion-safe:animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_2]"
          }`}
        />
        <p
          key={complete ? "words-done" : "words-going"}
          ref={holdMessage}
          className={`ss-display min-w-0 break-words text-2xl text-ink max-sm:!leading-[0.96] sm:text-4xl ${complete ? "" : "max-sm:min-h-[46px]"}`}
        >
          {message}
        </p>
      </div>
      {/* On a phone it has the whole width, and the digits take none of it. */}
      <p
        key={complete ? "line-done" : "line-going"}
        ref={holdLine}
        className={`col-span-2 row-start-2 text-sm text-ink-muted sm:col-span-1 sm:pl-[26px] ${
          complete ? "" : "min-h-12 lg:min-h-6"
        }`}
      >
        {line}
        {computer && status === "live" && (
          <>
            {" "}
            {onClock?.cpuPlan ? <PlanTag plan={onClock.cpuPlan} /> : <span className="ss-tag">Computer</span>}
          </>
        )}
      </p>
      {complete ? (
        <Link
          id={SEE_RESULTS_LINK_ID}
          href={props.resultsHref}
          className="ss-btn ss-btn-lamp ss-btn-sm col-start-2 row-start-1 sm:row-span-2"
          onClick={wantArrivalFocus}
        >
          {props.mine ? "See your grade" : "See the grades"}
        </Link>
      ) : (waiting && timeLeft === null) || (spent && !picking) || (!digits && !picking && !noLimit) ? null : (
        <p
          role="timer"
          className={`ss-fig col-start-2 row-start-1 font-semibold leading-none sm:row-span-2 ${
            digits
              ? `text-[34px] sm:text-[56px] ${ending ? "text-flare-ink" : "text-accent"}`
              : noLimit
                ? "text-sm text-ink-muted"
                : // Small enough on a phone that "Team 10 is on the clock" keeps to two lines beside it.
                  "text-lg text-accent sm:text-2xl"
          }`}
        >
          {digits ? (
            <>
              <span className="sr-only">Time left </span>
              {clockDigits(timeLeft)}
            </>
          ) : picking ? (
            "Picking"
          ) : (
            "No time limit"
          )}
        </p>
      )}
      {/* A row of its own, so the digits take no room from it on a phone. */}
      {props.path && <div className="col-span-2 row-start-3 min-w-0">{props.path}</div>}
      {/* A computer that picks at once has no bar, and the space stays for the next person's. */}
      {!complete && (share !== null || pickTimerSeconds !== null || cpuPickSpeedSeconds > 0) && (
        <div aria-hidden="true" data-clock-bar="" className={`col-span-2 row-start-4 mt-2 h-1.5 ${share === null ? "" : "bg-line"}`}>
          {share !== null && (
            <div
              // New for each pick, or the bar would be seen filling up as its time starts.
              key={pickNo}
              // Scaled, not resized, so a second passing never lays the page out again.
              className={`h-full origin-left ${ending ? "bg-flare-ink" : "bg-lamp"}${
                status === "live" ? " duration-1000 ease-linear motion-safe:transition-transform" : ""
              }`}
              style={{ transform: `scaleX(${share.toFixed(4)})` }}
            />
          )}
        </div>
      )}
      {props.over}
      {props.below}
    </section>
  );
}
