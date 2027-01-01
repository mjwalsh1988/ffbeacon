import { roundDirectionWords } from "@/components/mock-draft/board/board-helpers";
import { ThreeRrTag } from "@/components/mock-draft/three-rr-tag";
import { roundDirection } from "@/lib/mock-draft/order";
import type { DraftOrderType } from "@/lib/mock-draft/types";

/**
 * Which way a round runs: a drawn arrow for the eyes and the same thing in
 * words, to follow the round number in a board row head ("Round 3, right to
 * left, third round reversal").
 */
export function RoundArrow({ round, order }: { round: number; order: DraftOrderType }) {
  const { direction, thirdRoundReversal } = roundDirection(round, order);
  const reversed = direction === "right_to_left";
  const words = `, ${roundDirectionWords(round, order)}`;

  return (
    <span className="flex flex-col items-start gap-1">
      <svg
        width="30"
        height="12"
        viewBox="0 0 30 12"
        aria-hidden="true"
        focusable="false"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className={`text-accent ${reversed ? "-scale-x-100" : ""}`}
      >
        <path d="M1 6h27 M22 1l6 5-6 5" />
      </svg>
      <span className="sr-only">{words}</span>
      {thirdRoundReversal && (
        // The words above already say it.
        <span aria-hidden="true">
          <ThreeRrTag />
        </span>
      )}
    </span>
  );
}
