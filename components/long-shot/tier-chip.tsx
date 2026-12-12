/**
 * A tier tag (plan 18A.8): a square mono .ss-tag with the tier word and its
 * icon. The fill differs by tier (plain, wash, violet, ink, lamp) and a miss is
 * the flare tag. The word is always present, so nothing depends on the fill.
 */

import { tierIcon } from "@/lib/long-shot/tier-style";
import type { Tier } from "@/lib/long-shot/types";
import { MISS_STYLE, TIER_STYLE } from "@/lib/long-shot/tier-style";

const TIER_TAG: Record<Tier, string> = {
  chalk: "",
  field: "ss-tag-wash",
  deep: "ss-tag-violet",
  sleeper: "ss-tag-ink",
  long_shot: "ss-tag-lamp",
};

export function TierChip({ tier, size = "md" }: { tier: Tier | null; size?: "sm" | "md" }) {
  const Icon = tierIcon(tier);
  const style = tier ? TIER_STYLE[tier] : null;
  const fill = tier ? TIER_TAG[tier] : "ss-tag-flare";
  const pad = size === "sm" ? "" : "text-xs";
  return (
    <span className={`ss-tag inline-flex items-center gap-1.5 ${fill} ${pad}`}>
      {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />}
      <span>{style ? style.word : MISS_STYLE.word}</span>
    </span>
  );
}
