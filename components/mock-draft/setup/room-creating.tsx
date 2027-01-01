"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PageBody } from "@/components/app-shell/page-body";
import { useRoomAnnouncer } from "../room-announcer";
import { LONG_AFTER_MS, STEP_WORDS, type CreationState } from "./room-creation";

/**
 * The page shown while a new room is made and opened, and when that fails. It needs
 * a RoomAnnouncerProvider above it. Each step is said once, as it starts, and an
 * older step still waiting to be said is dropped.
 */

export interface RoomCreatingProps {
  state: CreationState;
  onRetry: () => void;
  onBack: () => void;
}

const H1 = "ss-display break-words text-[clamp(36px,6vw,64px)] text-ink outline-offset-4";
const LINK = "ss-btn ss-btn-lamp";

const FAILED_HEADING = {
  refused: "Your room was not created",
  slow: "Your room is slow to open",
} as const;

const FAILED_HELP = {
  refused: "Your choices are still here.",
  slow: "Open it from here. Do not create another one.",
} as const;

const SIGN_IN_HELP = "Sign in, then make your choices again.";
const USUAL_LINE = "This can take a few seconds. Keep this page open.";
const LONG_LINE = "This is taking longer than usual. We are still working on it.";

/** The refusals that sending the same form again can get past. */
const RETRYABLE: ReadonlySet<string> = new Set(["failed", "session_unchecked", "rate_limited"]);

export function RoomCreating({ state, onRetry, onBack }: RoomCreatingProps) {
  const announcer = useRoomAnnouncer();
  const heading = useRef<HTMLHeadingElement>(null);
  const said = useRef("");
  const { failure, steps, step, code, orderFailed } = state;
  const done = Math.max(0, steps.indexOf(step));
  const now = `Step ${done + 1} of ${steps.length}: ${STEP_WORDS[step]}`;
  const signedOut = failure?.code === "signed_out";
  const help = failure ? (signedOut ? SIGN_IN_HELP : FAILED_HELP[failure.kind]) : "";
  // Focus reads the heading of a failure, so the spoken line leaves it out.
  const line = failure ? `${failure.message} ${help}` : now;
  const failed = failure?.kind ?? null;
  const retry = failure?.kind === "refused" && RETRYABLE.has(failure.code ?? "");
  const [long, setLong] = useState(false);

  useEffect(() => {
    heading.current?.focus();
  }, [failed]);

  useEffect(() => {
    if (said.current === line) return;
    said.current = line;
    announcer.drop(["notice"]);
    announcer.now(line);
  }, [line, announcer]);

  // Said once for a try, however many more steps are slow.
  useEffect(() => {
    if (failed) return setLong(false);
    if (long) return;
    const timer = setTimeout(() => {
      setLong(true);
      announcer.polite(LONG_LINE);
    }, LONG_AFTER_MS);
    return () => clearTimeout(timer);
  }, [step, failed, long, announcer]);

  if (failure) {
    return (
      <PageBody>
        <p className="ss-kicker">Mock draft</p>
        <h1 key="failed" ref={heading} tabIndex={-1} className={`${H1} mt-2`}>
          {FAILED_HEADING[failure.kind]}
        </h1>
        <div className="mt-6 max-w-2xl border-l-4 border-flare-ink pl-4">
          <p className="text-[17px] font-bold text-ink">{failure.message}</p>
          <p className="mt-1 text-[17px] text-ink-muted">{help}</p>
        </div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {retry && (
            <button type="button" className={LINK} onClick={onRetry}>
              Try again
            </button>
          )}
          {signedOut && (
            <Link href={"/login?next=/mock-draft/new" as Route} className={LINK}>
              Sign in
            </Link>
          )}
          {failure.kind === "slow" && code ? (
            // A full page load, which starts over if the quick move stalled.
            <a href={`/mock-draft/${code}${orderFailed ? "?order=failed" : ""}`} className={LINK}>
              Open your room
            </a>
          ) : (
            <button type="button" className="ss-btn ss-btn-outline" onClick={onBack}>
              Back to your choices
            </button>
          )}
        </div>
      </PageBody>
    );
  }

  return (
    <PageBody>
      <p className="ss-kicker">Mock draft</p>
      <h1 key="working" ref={heading} tabIndex={-1} className={`${H1} mt-2`}>
        Building your mock draft room
      </h1>
      <p className="mt-3 text-[17px] text-ink-muted">{long ? LONG_LINE : USUAL_LINE}</p>
      <div className="mt-8 max-w-2xl">
        <p className="font-mono text-sm text-ink-muted">{`Step ${done + 1} of ${steps.length}`}</p>
        <div
          role="progressbar"
          aria-label="Building your room"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
          aria-valuetext={now}
          className="mt-2 flex gap-1"
        >
          {/* The current step is marked by its border: a fill would claim progress. */}
          {steps.map((id, index) => (
            <span key={id} className={`ss-bar flex-1 ${index === done ? "border-accent motion-safe:animate-pulse" : ""}`}>
              {index < done && !(id === "order" && orderFailed) && <span className="ss-bar-fill block" />}
            </span>
          ))}
        </div>
        <ol role="list" className="mt-6 border-t border-line-soft">
          {steps.map((id, index) => (
            <li
              key={id}
              aria-current={index === done ? "step" : undefined}
              className="flex items-baseline justify-between gap-4 border-b border-line-soft py-3"
            >
              <span className={index === done ? "font-bold text-ink" : "text-ink-muted"}>{STEP_WORDS[id]}</span>{" "}
              <span className={`font-mono text-xs ${index === done ? "text-accent" : "text-ink-subtle"}`}>
                {index < done ? (id === "order" && orderFailed ? "Not saved" : "Done") : index === done ? "Working" : "Next"}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </PageBody>
  );
}
