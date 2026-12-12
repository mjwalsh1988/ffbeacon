"use client";

import { forwardRef } from "react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { PositionChip } from "@/components/position-chip";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { finishesSentence, type CardPlayer } from "@/lib/ranking-boards/card-text";
import { nflTeamName } from "@/lib/nfl-teams";

/** The sentence the whole card is named by (plan section 10). */
export function cardSentence(player: CardPlayer): string {
  const team = player.team ? nflTeamName(player.team) ?? player.team : "free agent";
  const age = player.age != null ? `, age ${player.age}` : "";
  return `Choose ${player.name}, ${player.position}, ${team}${age}, ${finishesSentence(player)}`;
}

/**
 * One side of a Beacon Ranker question (plan section 13.3). The whole card is
 * the button: its accessible name is the full sentence, and the visible card
 * is that sentence's content, so nothing is drawn twice. Both sides are drawn
 * identically so neither looks like the default, and nothing is pre-selected.
 *
 * The button element is stable across questions (the caller keys it by side),
 * so focus stays put after an answer. The inner content is keyed by player, so
 * it remounts and plays its entrance, which reduced motion turns off.
 */
export const ComparisonCard = forwardRef<
  HTMLButtonElement,
  {
    player: CardPlayer;
    digit: 1 | 2;
    onChoose: () => void;
    disabled?: boolean;
    /** The side just chosen lifts for a moment. */
    lifted?: boolean;
  }
>(function ComparisonCard({ player, digit, onChoose, disabled, lifted }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onChoose}
      disabled={disabled}
      aria-label={cardSentence(player)}
      aria-keyshortcuts={String(digit)}
      className={`group relative flex w-full flex-col overflow-hidden border-t-[6px] border-line p-4 pl-0 text-left hover:bg-wash disabled:opacity-60 sm:p-5 sm:pl-0 ${
        lifted ? "ranker-lift" : ""
      }`}
    >
      <span className="ss-display absolute right-0 top-3 text-[34px] text-ink-subtle">
        {digit}
      </span>
      <span key={player.playerId} className="ranker-enter flex flex-col gap-3">
        <span className="flex items-center gap-4">
          <PlayerHeadshot
            sleeperId={player.sleeperId}
            position={player.position}
            name={player.name}
            size={96}
          />
          <span className="min-w-0">
            <span className="ss-display block text-[clamp(30px,4vw,40px)] text-ink">
              {player.name}
            </span>
            <span className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <PositionChip position={player.position} />
              <span className="inline-flex items-center gap-1.5">
                <NflTeamLogo team={player.team} size={20} />
                {player.team ?? "FA"}
              </span>
              {player.age != null && <span>Age {player.age}</span>}
            </span>
          </span>
        </span>
        <span className="flex flex-wrap gap-1.5">
          {player.finishes.length === 0 ? (
            <span className="text-sm text-ink-muted">
              {player.rookie ? "Rookie, no NFL finishes" : "No finishes in the last three seasons"}
            </span>
          ) : (
            player.finishes.map((f) => (
              <span
                key={f.season}
                className="ss-tag ss-fig"
              >
                {f.season} {player.position}
                {f.finish}
              </span>
            ))
          )}
        </span>
      </span>
      <span className="ss-btn mt-4 self-start group-focus-visible:outline group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus">
        Choose {player.name}
      </span>
    </button>
  );
});
