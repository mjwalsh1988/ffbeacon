/**
 * The header every section of an active Signal Scout round opens with: a
 * small kicker naming the kind of section, then the title in the display face
 * under a 3 px rule. The icon is a plain decorative glyph, not a boxed badge.
 * The tone only recolors the kicker: something you read (accent), something you
 * spend on (violet), or something that went wrong (danger).
 *
 * Presentational server component.
 */

import type { LucideIcon } from "lucide-react";

const TONES = {
  cyan: {
    chip: "text-accent",
    eyebrow: "text-accent",
  },
  purple: {
    chip: "text-violet-ink",
    eyebrow: "text-violet-ink",
  },
  danger: {
    chip: "text-signal-danger",
    eyebrow: "text-signal-danger",
  },
} as const;

export function ScoutSectionHead({
  icon: Icon,
  eyebrow,
  title,
  id,
  tone = "cyan",
  action,
}: {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  /** id for the heading, referenced by the section's aria-labelledby. */
  id: string;
  tone?: keyof typeof TONES;
  /** Anything pinned to the right of the header, such as a count. */
  action?: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div className="flex items-center gap-3 border-t-[3px] border-line pt-3">
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 shrink-0 items-center justify-center ${t.chip}`}
      >
        <Icon className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`ss-label font-semibold ${t.eyebrow}`}
        >
          {eyebrow}
        </p>
        <h4 id={id} className="ss-display text-[28px] text-ink sm:text-[34px]">
          {title}
        </h4>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
