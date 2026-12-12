/**
 * A state word in a square tag. The word is always there; the fill and the
 * border style never carry meaning alone.
 */

import type { Chip, Tone } from "@/lib/commerce/transitions";

const TONE_CLASSES: Record<Tone, string> = {
  positive: "ss-tag-ink",
  warning: "ss-tag-lamp",
  danger: "ss-tag-flare",
  cyan: "ss-tag-wash",
  purple: "ss-tag-violet",
  muted: "ss-tag-dashed",
};

export function StatusChip({ chip }: { chip: Chip }) {
  return <span className={`ss-tag ${TONE_CLASSES[chip.tone]}`}>{chip.word}</span>;
}
