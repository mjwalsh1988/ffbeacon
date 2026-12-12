"use client";

/**
 * One prompt on screen (plan 5.3): the status line with the prompt number,
 * the mode and, in Hurry-Up, the clock; the small field strip as progress;
 * the prompt as an h2 (the focus target on load); the player picker; Answer,
 * and in Film Room Skip and End practice; the running base score.
 */

import { forwardRef, useState } from "react";
import { FieldStrip } from "@/components/long-shot/field-strip";
import type { SearchPlayerResult } from "@/components/player-guess-combobox";
import { addDays } from "@/lib/game-date";
import { longDayLabel } from "@/lib/long-shot/dates";
import { MODE_NAMES, type PromptDto } from "@/lib/long-shot/types";
import { Countdown } from "./countdown";
import { LongShotPlayerCombobox } from "./player-combobox";
import { stripRecords } from "./strip-records";

export const PromptCard = forwardRef<
  HTMLHeadingElement,
  {
    prompt: PromptDto;
    today: string;
    limitSeconds: number;
    busy: boolean;
    error: string | null;
    onAnswer: (player: SearchPlayerResult) => void;
    onTimeout: () => void;
    onSkip: () => void;
    onEnd: () => void;
  }
>(function PromptCard({ prompt, today, limitSeconds, busy, error, onAnswer, onTimeout, onSkip, onEnd }, headingRef) {
  const [chosen, setChosen] = useState<SearchPlayerResult | null>(null);
  const hurry = prompt.mode === "hurry_up";
  const pastDay = prompt.mode === "film_room" && prompt.gameDate !== today;
  return (
    <div>
      <div>
        <p className="ss-display text-[32px] text-ink">
          Prompt {prompt.position} of {prompt.promptCount}, {MODE_NAMES[prompt.mode]}
        </p>
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {Array.from({ length: prompt.promptCount }, (_, i) => i + 1).map((n) => (
            <span
              key={n}
              className={`h-3 flex-1 border-2 ${n < prompt.position ? "border-line bg-ink" : n === prompt.position ? "border-accent" : "border-line"}`}
            />
          ))}
        </div>
        <div className="mt-3">
          <FieldStrip records={stripRecords(prompt.answers, prompt.promptCount)} total={prompt.basePoints} size="small" />
        </div>
      </div>
      {hurry && prompt.remainingMs !== null && (
        <div className="mt-6">
          <Countdown
            key={`${prompt.attemptId}-${prompt.position}`}
            remainingMs={prompt.remainingMs}
            limitSeconds={prompt.timerSeconds ?? limitSeconds}
            position={prompt.position}
            promptCount={prompt.promptCount}
            onExpire={onTimeout}
          />
        </div>
      )}

      {pastDay && (
        <p className="mt-5 text-sm text-violet-ink">
          Film Room: {prompt.gameDate === addDays(today, -1) ? "yesterday's puzzle" : "a past puzzle"} ({longDayLabel(prompt.gameDate)}). Today&apos;s opens after your Hurry-Up.
        </p>
      )}

      <p className="ss-kicker mt-6" aria-hidden="true">
        The prompt
      </p>
      <h2 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-bold leading-snug text-ink">
        {prompt.promptText}
      </h2>

      <div className="mt-6 border-t-3 border-line pt-6">
        <LongShotPlayerCombobox disabled={busy} chosen={chosen} onChoose={setChosen} />
        {error && (
          <p className="mt-3 text-sm font-medium text-signal-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={!chosen || busy}
            onClick={() => chosen && onAnswer(chosen)}
            className="ss-btn ss-btn-lamp min-h-14 w-full"
          >
            Answer
          </button>
          {!hurry && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onSkip}
                className="ss-btn ss-btn-outline"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onEnd}
                className="ss-btn ss-btn-outline"
              >
                End practice
              </button>
            </>
          )}
        </div>
      </div>

      <p className="mt-6 border-t border-line pt-4 text-base text-ink-muted">
        Score so far: <span className="font-mono font-bold tabular-nums text-ink">{prompt.basePoints}</span> points
      </p>
    </div>
  );
});
