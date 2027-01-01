import { InfoTooltip } from "@/components/info-tooltip";

const EXPLANATION =
  "3RR means third round reversal. Round 3 runs the same way as round 2, then the draft goes back and forth as usual.";

/** The third round reversal tag. `explain` adds the tooltip that says what it means. */
export function ThreeRrTag({ explain = false }: { explain?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="ss-tag ss-tag-lamp">3RR</span>
      {explain && <InfoTooltip content={EXPLANATION} />}
    </span>
  );
}
