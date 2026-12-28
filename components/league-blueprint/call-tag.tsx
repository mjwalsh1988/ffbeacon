/**
 * A buy, sell or hold call as text (plan 9.18). A span, not a button. The
 * visible word is the whole call ("Hard sell", "Build around"), so color never
 * carries the state alone; the note, when present, is text beside the tag.
 */

import { callLabel } from "@/lib/league-blueprint/calls";
import type { CallStrength, PlayerCall } from "@/lib/league-blueprint/types";

const BASE = "ss-tag shrink-0 uppercase";

const TONE: Record<PlayerCall["call"], string> = {
  sell: "ss-tag-flare",
  build: "ss-tag-violet",
  hold: "ss-tag-dashed !border-line",
  cut: "ss-tag-ink",
};

export function CallTag({ call }: { call: PlayerCall }) {
  return <span className={`${BASE} ${TONE[call.call]}`}>{callLabel(call)}</span>;
}

/** A buy target's strength: "Hard buy" or "Soft buy". */
export function BuyTag({ strength }: { strength: CallStrength }) {
  return (
    <span className={`${BASE} ss-tag-lamp`}>
      {strength === "hard" ? "Hard buy" : "Soft buy"}
    </span>
  );
}

/** A defender or specialist: no value, no call. */
export function NoMarketValue() {
  return <span className="text-xs font-medium text-ink-subtle">No market value</span>;
}
