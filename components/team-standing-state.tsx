import { CircleDashed } from "lucide-react";

/**
 * What sits in a status slot for a synced league with no tag: chopped, season
 * over, waiting on the draft and so on (lib/league-standing-state.ts). The same
 * dashed shape as TeamStatusPending, so it reads as an absence of a tag.
 *
 * The label wraps: the longest one has to fit a 360 px screen.
 */

const SIZE = {
  sm: { pill: "gap-1", icon: "h-3 w-3" },
  md: { pill: "gap-1.5", icon: "h-3.5 w-3.5" },
} as const;

export function TeamStandingState({
  label,
  reason,
  size = "md",
}: {
  label: string;
  /** Left out where the sentence is already printed beside the badge. */
  reason?: string;
  size?: keyof typeof SIZE;
}) {
  const dims = SIZE[size];
  return (
    <span
      title={reason}
      aria-label={reason ? `${label}. ${reason}` : undefined}
      className={`inline-flex max-w-full items-center whitespace-normal ss-tag ss-tag-dashed uppercase text-ink-muted ${dims.pill}`}
    >
      <CircleDashed aria-hidden="true" className={`${dims.icon} shrink-0`} />
      {label}
    </span>
  );
}
