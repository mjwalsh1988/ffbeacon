"use client";

import { useId, useState } from "react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { PlayerHeadshot } from "@/components/player-headshot";
import { PositionChip } from "@/components/position-chip";
import type { CardPlayer } from "@/lib/ranking-boards/card-text";
import { PlaceAtRank } from "./place-at-rank";

/**
 * The three-win prompt (plan sections 5.2 and 13.5). A decision, so a centered
 * dialog. It replaces the question the reader was on, so it takes focus and
 * its heading says why it appeared. Escape and the close button mean "keep
 * comparing": the prompt must never leave the run stuck with no question open.
 */
export function StreakPrompt({
  open,
  player,
  streak,
  maxRank,
  boardNames,
  onPlace,
  onContinue,
  error = null,
}: {
  open: boolean;
  player: CardPlayer | null;
  streak: number;
  maxRank: number;
  boardNames: string[];
  onPlace: (rank: number) => void;
  onContinue: () => void;
  /** Why the last answer was not saved. Shown inside the dialog: an alert
   * behind an open modal may not be seen or spoken. */
  error?: string | null;
}) {
  const headingId = useId();
  const [placing, setPlacing] = useState(false);
  if (!player) return null;
  return (
    <SlideUpDialog
      open={open}
      onClose={onContinue}
      label={`${player.name} has won ${streak} in a row`}
      labelledBy={headingId}
      desktopPlacement="center"
      closeLabel="Keep comparing"
    >
      <div className="space-y-4 p-6">
        <h2 id={headingId} className="ss-display text-[clamp(26px,4vw,34px)] text-ink">
          {player.name} has won {streak} in a row. Place him at a rank, or keep comparing?
        </h2>
        <div className="flex items-center gap-3">
          <PlayerHeadshot sleeperId={player.sleeperId} position={player.position} name={player.name} size={48} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink">{player.name}</span>
            <span className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
              <PositionChip position={player.position} />
              {player.team ?? "FA"}
            </span>
          </span>
        </div>
        {error && (
          <p role="alert" className="text-sm text-signal-danger">
            {error}
          </p>
        )}
        {placing ? (
          <PlaceAtRank
            playerName={player.name}
            maxRank={maxRank}
            board={boardNames}
            onPlace={(rank) => {
              setPlacing(false);
              onPlace(rank);
            }}
            focusOnMount
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPlacing(true)}
              className="ss-btn ss-btn-violet min-h-14"
            >
              Place him at a rank
            </button>
            <button
              type="button"
              onClick={onContinue}
              className="ss-btn ss-btn-outline min-h-14"
            >
              Keep comparing one at a time
            </button>
          </div>
        )}
      </div>
    </SlideUpDialog>
  );
}
