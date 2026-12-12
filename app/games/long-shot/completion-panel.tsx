"use client";

/**
 * The completion sheet (plan 5.4 and 18A.9). The h2 "Your day" is the focus
 * target. The total at poster size, the settled bonus once there is one, the full field strip with every
 * marker labeled and the record list with faces, the letter tiles the share
 * text encodes, a stats strip in Hurry-Up, the two copy buttons and the next
 * step.
 */

import { RadioTower } from "lucide-react";
import { forwardRef } from "react";
import { FieldStrip } from "@/components/long-shot/field-strip";
import { CopyLinkButton } from "@/components/copy-link-button";
import { CopyTextButton } from "@/components/copy-text-button";
import { trackEvent } from "@/lib/analytics";
import { buildShareText } from "@/lib/long-shot/share";
import { TIER_STYLE } from "@/lib/long-shot/tier-style";
import { MISS_LETTER, TIER_LETTERS, type CompletedDto, type Tier } from "@/lib/long-shot/types";
import { stripRecords } from "./strip-records";

function Tile({ tier }: { tier: Tier | null }) {
  const style = tier ? TIER_STYLE[tier] : null;
  return (
    <li
      className={`ss-display flex h-14 w-14 items-center justify-center border-2 text-[32px] ${
        style ? `border-line ${tier === "long_shot" ? "bg-lamp text-on-lamp" : ""}` : "border-flare-ink"
      }`}
    >
      <span className={tier === "long_shot" ? "" : style ? "text-ink" : "text-signal-danger"}>
        {tier ? TIER_LETTERS[tier] : MISS_LETTER}
        <span className="sr-only">, {style ? style.word : "miss"}</span>
      </span>
    </li>
  );
}

function Figure({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <div className="min-w-0">
      <p className="ss-display text-[40px] tabular-nums text-ink">
        {value}
        <span className="sr-only"> {unit}</span>
      </p>
      <p className="ss-label mt-2 text-ink-subtle">{label}</p>
    </div>
  );
}

export const CompletionPanel = forwardRef<
  HTMLHeadingElement,
  {
    completed: CompletedDto;
    filmRoomEnabled: boolean;
    busy: boolean;
    onFilmRoom: () => void;
    onBack: () => void;
  }
>(function CompletionPanel({ completed, filmRoomEnabled, busy, onFilmRoom, onBack }, headingRef) {
  const a = completed.attempt;
  const hurry = a.mode === "hurry_up";
  const tiers: Array<Tier | null> = [];
  for (let pos = 1; pos <= a.promptCount; pos++) tiers.push(a.answers.find((x) => x.position === pos)?.tier ?? null);
  const anyLongShot = tiers.includes("long_shot");
  const share = buildShareText(tiers, a.basePoints, a.settled ? a.bonusPoints : 0, a.gameDate);

  return (
    <section aria-labelledby="ls-your-day">
      <p className="ss-kicker">Day complete</p>
      <h2
        id="ls-your-day"
        ref={headingRef}
        tabIndex={-1}
        className="ss-display mt-1 text-[clamp(32px,4vw,44px)] text-ink"
      >
        Your day
      </h2>
      <p
        className={`ss-display mt-4 text-[clamp(96px,26vw,168px)] tabular-nums ${
          anyLongShot ? "text-accent" : "text-ink"
        }`}
      >
        {a.basePoints}
        <span className="sr-only"> points</span>
      </p>
      {a.settled && a.bonusPoints > 0 && (
        <p className="ss-tag ss-tag-lamp mt-3 inline-flex items-center gap-2">
          <RadioTower aria-hidden="true" className="h-3.5 w-3.5" />+{a.bonusPoints} Lone Signal
        </p>
      )}

      <div className="mt-6">
        <FieldStrip records={stripRecords(a.answers, a.promptCount)} total={a.basePoints} labelMarkers showHeadshots />
      </div>

      <div className="mt-6 border-t-3 border-line pt-5">
        <h3 className="ss-kicker">Your letters</h3>
        <ol className="mt-3 flex flex-wrap gap-2" aria-label="Tier letters in prompt order">
          {tiers.map((t, i) => (
            <Tile key={i} tier={t} />
          ))}
        </ol>
      </div>

      {hurry ? (
        <div className="mt-6 grid grid-cols-3 gap-4 border-t-3 border-line pt-5">
          <Figure value={completed.rank ? `#${completed.rank}` : "-"} unit="today's rank" label="Today's rank" />
          <Figure value={String(completed.currentStreak ?? 0)} unit="day streak" label="Streak" />
          <Figure value={String(completed.bestDayPoints ?? a.basePoints)} unit="points, best day" label="Best day" />
        </div>
      ) : (
        <p className="mt-6 border-t-3 border-line pt-5 text-sm text-ink-muted">Practice round. Nothing was recorded.</p>
      )}
      {hurry && (
        <p className="mt-4 text-sm text-ink-muted">
          Lone Signal bonuses are settled overnight; check back tomorrow.
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-start gap-3 border-t-3 border-line pt-5">
        <CopyTextButton
          text={share}
          label="Copy result"
          ariaLabel="Copy your Long Shot result as text"
          noun="Result"
          onCopied={() => trackEvent("long_shot_share", { method: "copy_text" })}
        />
        <CopyLinkButton
          href="/games/long-shot"
          ariaLabel="Copy the Long Shot page link"
          label="Copy page link"
          onCopied={() => trackEvent("long_shot_share", { method: "copy_link" })}
        />
      </div>
      <pre className="mt-3 whitespace-pre-wrap bg-wash p-3 font-mono text-xs text-ink-muted">
        {share}
      </pre>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        {hurry && filmRoomEnabled && (
          <button
            type="button"
            disabled={busy}
            onClick={onFilmRoom}
            className="ss-btn ss-btn-violet"
          >
            Replay today in Film Room
          </button>
        )}
        {!hurry && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onBack}
              className="ss-btn ss-btn-outline"
            >
              Back
            </button>
            {filmRoomEnabled && (
              <button
                type="button"
                disabled={busy}
                onClick={onFilmRoom}
                className="ss-btn ss-btn-violet"
              >
                Play again in Film Room
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
});
