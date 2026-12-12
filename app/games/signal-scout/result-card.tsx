/**
 * Result reveal: the four completed-round outcomes (won, solved_late,
 * failed, skipped). Laid out as a ruled sheet with no card box: a kicker, the
 * outcome headline, the score at poster size in ss-display, and a mono tag for
 * the outcome. Pure presentational; the caller (signal-scout-client.tsx) owns
 * focus management for the id below.
 */

import { BadgeCheck } from "lucide-react";
import type { CompletedRoundDto } from "@/lib/signal-scout/round-engine";
import { PlayerHeadshot } from "@/components/player-headshot";
import { ClueGrid } from "./clue-grid";
import { BadReads } from "./bad-reads";

interface Tone {
  eyebrowClass: string;
  headline: string;
  headlineClass: string;
  subline: string;
}

function buildTones(maxWrongGuesses: number): Record<CompletedRoundDto["status"], Tone> {
  const failedSubline =
    maxWrongGuesses === 3
      ? "Three Bad Reads. The signal is gone."
      : `${maxWrongGuesses} Bad Reads. The signal is gone.`;

  return {
    won: {
      eyebrowClass: "text-accent",
      headline: "Signal Found",
      headlineClass: "text-ink",
      subline: "Clean decode. The signal is yours.",
    },
    solved_late: {
      eyebrowClass: "text-signal-warning",
      headline: "Signal Found Too Late",
      headlineClass: "text-signal-warning",
      subline: "The signal burned out before you decoded it. No points, and your Signal Streak resets.",
    },
    failed: {
      eyebrowClass: "text-signal-danger",
      headline: "Signal Lost",
      headlineClass: "text-signal-danger",
      subline: failedSubline,
    },
    skipped: {
      eyebrowClass: "text-ink-subtle",
      headline: "Signal Skipped",
      headlineClass: "text-ink",
      subline: "Round closed, no score. Your Signal Streak resets.",
    },
  };
}

export interface ResultCardProps {
  round: CompletedRoundDto;
  showPlayerImages: boolean;
  streaks: { signalStreak: number; dailyStreak: number };
}

export function ResultCard({ round, showPlayerImages, streaks }: ResultCardProps) {
  const tones = buildTones(round.maxWrongGuesses);
  const tone = tones[round.status];
  const isWon = round.status === "won";
  const cleanRead = isWon && round.wrongGuesses === 0;

  const revealedKeys = new Set(round.revealedClues.map((c) => c.clueKey));
  const unseenKeys = round.allClues
    .filter((c) => !revealedKeys.has(c.clueKey))
    .map((c) => c.clueKey);

  // Result states announce assertively (plan section 26: role="alert").
  // This node mounts exactly once with the card; the client root deliberately
  // does NOT also announce completion on its polite region.
  const alertText = `${tone.headline}. The player was ${round.target.name}.${
    isWon ? ` ${round.scoreAwarded} points banked.` : ""
  }`;

  return (
    <div className="border-t-[6px] border-line pt-5 sm:pt-6">
      <p role="alert" className="sr-only">
        {alertText}
      </p>

      <div>
        <p className={`ss-kicker ${tone.eyebrowClass}`}>Round complete</p>

        <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <h3
            id="signal-scout-result-heading"
            tabIndex={-1}
            aria-label={tone.headline}
            className="ss-display max-w-xl text-[clamp(32px,5vw,48px)]"
          >
            <span className={tone.headlineClass}>{tone.headline}</span>
          </h3>

          <div className="shrink-0 sm:text-right">
            {isWon ? (
              <p className="ss-display text-[clamp(64px,12vw,120px)] text-accent">
                {round.scoreAwarded.toLocaleString("en-US")}
              </p>
            ) : (
              <p className="ss-display text-[clamp(64px,12vw,120px)] text-ink-subtle">0</p>
            )}
            <p className="mt-1 text-sm text-ink-subtle">{isWon ? "points banked" : "no score"}</p>
          </div>
        </div>

        {cleanRead && (
          <div className="mt-3">
            <span className="ss-tag ss-tag-lamp inline-flex items-center gap-1.5">
              <BadgeCheck aria-hidden="true" className="h-3.5 w-3.5" />
              Clean Read
            </span>
          </div>
        )}

        <p className="mt-3 text-base text-ink-muted">{tone.subline}</p>

        <div className="mt-5 flex items-center gap-3 border-t-[3px] border-line pt-5">
          {/* Decorative: the player's name renders as adjacent visible text below. */}
          <PlayerHeadshot
            sleeperId={showPlayerImages ? round.target.sleeperId : null}
            name=""
            size={64}
          />
          <div className="min-w-0">
            <p className="text-lg font-bold text-ink">{round.target.name}</p>
            <p className="text-sm text-ink-muted">
              {round.target.position}
              {round.target.team ? `, ${round.target.team}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <StreakChip
            label="Signal Streak"
            value={streaks.signalStreak}
            marker={isWon ? "+1" : "reset"}
          />
          <StreakChip label="Daily Scout Streak" value={streaks.dailyStreak} />
        </div>

        <BadReads badReads={round.badReads} />

        <div className="mt-6 border-t-[3px] border-line pt-5">
          <ClueGrid
            clues={round.allClues}
            heading="Full clue sheet"
            eyebrow="Declassified"
            headingId="signal-scout-full-clue-sheet-heading"
            unseenKeys={unseenKeys}
          />
        </div>
      </div>
    </div>
  );
}

function StreakChip({
  label,
  value,
  marker,
}: {
  label: string;
  value: number;
  marker?: "+1" | "reset";
}) {
  return (
    <span className="ss-tag inline-flex items-center gap-1.5">
      <span className="text-ink-subtle">{label}:</span>
      <span className="font-mono font-semibold text-ink">{value}</span>
      {marker === "+1" && <span className="text-accent">+1</span>}
      {marker === "reset" && <span className="text-ink-subtle">reset</span>}
    </span>
  );
}
