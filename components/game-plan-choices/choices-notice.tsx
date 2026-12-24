"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { focusLost } from "./focus-lost";
import { CHOICES_PANEL_ID } from "./ids";

const LINK =
  "inline-flex min-h-11 items-center text-base font-bold text-ink underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

export type ChoicesNoticeState =
  /** The member's choices shaped what is below. `note` names one that did not. */
  | { kind: "applied"; summary: string; note?: string }
  /** The only choice they set is one that has no use here. */
  | { kind: "unused"; note: string }
  /** They asked for the standard plan. */
  | { kind: "standard" }
  /** Their choices are saved and could not be applied this time. */
  | { kind: "unavailable"; reason: "rate-limited" | "failed" | "unreadable" };

const UNAVAILABLE = {
  "rate-limited":
    "Your choices are saved, but too many plans were built from here in the last minute. This is the standard plan. Try again in a minute to see yours.",
  failed:
    "Your choices are saved, but your version could not be built just now. This is the standard plan.",
};

/**
 * Says whether the member's choices shaped what they are about to read. Drawn
 * above the advice on both pages, so filtered advice never goes unannounced.
 *
 * Switching between the two views changes only the address, so the page title
 * stays the same and nothing announces it. One link therefore stays in place
 * through the switch, keeping focus, and the line below it says what happened.
 */
export function ChoicesNotice({
  state,
  noun,
  standardHref,
  customHref,
}: {
  state: ChoicesNoticeState;
  /** "plan" or "trade ideas". */
  noun: "plan" | "trade ideas";
  /** Null when the standard view would show the same thing. */
  standardHref: string | null;
  customHref: string;
}) {
  const standard = state.kind === "standard";
  const switchHref = standard ? customHref : state.kind === "applied" ? standardHref : null;
  const standardName = noun === "plan" ? "standard plan" : "standard search";
  const root = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  /** The reader has asked for the other view and has not been shown it yet. */
  const asked = useRef(false);

  useEffect(() => {
    if (!asked.current) return;
    asked.current = false;
    setSaid(
      standard
        ? `This is the ${standardName}. Your choices are still saved.`
        : state.kind === "applied"
          ? `${noun === "plan" ? "This is your plan" : "These are your trade ideas"}, with your choices used.`
          : "Your choices could not be used. The reason is above.",
    );
    // The link is not drawn in every state it can lead to.
    if (focusLost()) root.current?.focus();
  }, [state.kind, standard, standardName, noun]);

  // The view can also come back with no notice at all, when it was refused.
  useEffect(
    () => () => {
      if (asked.current && focusLost()) document.getElementById(CHOICES_PANEL_ID)?.focus();
    },
    [],
  );

  return (
    <div
      ref={root}
      tabIndex={-1}
      className="mt-6 border-y border-line py-3 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {state.kind === "applied" && (
        <p className="text-[15px] leading-relaxed text-ink">
          <strong className="font-bold">Customized by you.</strong> {state.summary}
          {state.note && ` ${state.note}`}
        </p>
      )}
      {state.kind === "unused" && <p className="text-[15px] leading-relaxed text-ink">{state.note}</p>}
      {state.kind === "standard" && (
        <p className="text-[15px] leading-relaxed text-ink">
          <strong className="font-bold">This is the standard {noun === "plan" ? "plan" : "search"}.</strong> Your choices are
          still saved. They are not used in what you see here.
          {noun === "trade ideas" && " Trade ideas you passed on stay hidden."}
        </p>
      )}
      {state.kind === "unavailable" && (
        <p className="text-[15px] leading-relaxed text-ink">
          {state.reason === "unreadable"
            ? `Any choices you saved for this team could not be read just now, so ${noun === "plan" ? "this is the standard plan" : "these are the standard trade ideas"}.`
            : UNAVAILABLE[state.reason]}
        </p>
      )}
      <p className="flex flex-wrap gap-x-6">
        <a href={`#${CHOICES_PANEL_ID}`} className={LINK}>
          Change your choices
        </a>
        {/* A plain anchor, so the page is loaded again from the server. */}
        {state.kind === "unavailable" && (
          <a href={customHref} className={LINK}>
            Try again
          </a>
        )}
        {switchHref && (
          <Link
            key="switch"
            href={switchHref as Route}
            className={LINK}
            onClick={(e) => {
              // A new tab leaves this page as it is.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              asked.current = true;
              setSaid(standard ? `Loading your ${noun}.` : `Loading the ${standardName}.`);
            }}
          >
            {standard ? `Go back to your ${noun}` : `See the standard ${noun}`}
          </Link>
        )}
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
