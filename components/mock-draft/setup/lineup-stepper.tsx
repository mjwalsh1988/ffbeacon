"use client";

import { Minus, Plus } from "lucide-react";
import { LINEUP_SLOT_LIMITS, type LineupSlotKey } from "@/lib/mock-draft/types";
import { positionNounMap } from "@/lib/site";
import { useRoomAnnouncer } from "../room-announcer";

/** One starting spot with a button each way around its count (design spec 3.3). */

const SLOT_LABELS: Record<LineupSlotKey, string> = {
  ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { heading: true }),
  FLEX: "Flex (RB, WR or TE)",
  SUPER_FLEX: "Superflex (QB, RB, WR or TE)",
};

export interface LineupStepperProps {
  slot: LineupSlotKey;
  count: number;
  onChange: (count: number) => void;
}

export function LineupStepper({ slot, count, onChange }: LineupStepperProps) {
  const announcer = useRoomAnnouncer();
  const label = SLOT_LABELS[slot];
  const { min, max } = LINEUP_SLOT_LIMITS[slot];

  const step = (by: -1 | 1) => {
    const next = count + by;
    // Only the way being pressed, so a count past a limit can still come back.
    if (by < 0 && next < min) return announcer.polite(`${min} is the fewest for this spot`);
    if (by > 0 && next > max) return announcer.polite(`${max} is the most for this spot`);
    onChange(next);
    announcer.polite(`${label}, ${next}`);
  };

  const button = (by: -1 | 1, word: string, atLimit: boolean, Icon: typeof Plus) => (
    <button
      type="button"
      className="ss-btn ss-btn-outline ss-btn-sm w-11 !px-0"
      aria-disabled={atLimit ? true : undefined}
      onClick={() => step(by)}
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{`${word} ${label} spot`}</span>
    </button>
  );

  return (
    <li className="flex items-center justify-between gap-3 border-b border-line-soft py-2">
      <span className="min-w-0 font-bold text-ink">{label}</span>
      <span className="flex shrink-0 items-center gap-1">
        {button(-1, "Remove one", count <= min, Minus)}
        <span className="ss-display min-w-10 text-center text-[28px] text-ink">{count}</span>
        {button(1, "Add one", count >= max, Plus)}
      </span>
    </li>
  );
}
