/**
 * The home page's Beacon Plus strip with its one review row
 * (docs/beacon-plus-design.md 4.2 and 4.6). Nothing here reads the reader.
 */

import { BlueprintPreview } from "@/components/blueprint-feature-strip";
import type { PlusPageModel } from "@/lib/membership/plus-page";
import { PlusHomeStrip } from "./plus-home-strip";
import { ReviewRow } from "./review-row";

/** The example team's grades (docs/beacon-plus-design.md 3.4). */
const EXAMPLE_GRADES = [8, 9, 3, 6, 5, 4];

export function PlusHomeOffer({
  variant,
  startDate,
  monthlyCents,
  reviewCents,
  boardLimit,
  mockDraft,
  mockBoards,
}: {
  variant: "before" | "after";
  startDate: string;
  monthlyCents: number;
  /** Null when no review may be offered. */
  reviewCents: number | null;
  /** A member's ranking board limit. Null while every account has the same limit. */
  boardLimit: number | null;
  /** The mock draft switch is on. */
  mockDraft?: boolean;
  /** Ranking boards in mock drafts, when they are sold. */
  mockBoards?: PlusPageModel["mockBoards"];
}) {
  return (
    <div className="ss-page py-8 sm:py-12">
      <PlusHomeStrip
        variant={variant}
        startDate={startDate}
        monthlyCents={monthlyCents}
        boardLimit={boardLimit}
        mockDraft={mockDraft}
        mockBoards={mockBoards}
        preview={<BlueprintPreview grades={EXAMPLE_GRADES} overall="6.1" />}
      />
      {reviewCents !== null && <ReviewRow basicPriceCents={reviewCents} href="/tools/league-pulse" findLeague />}
    </div>
  );
}
