/**
 * The opening of one long-form section on a tool page: a large icon tile, a
 * short eyebrow and the section's heading, with an optional intro sentence.
 *
 * Written for the prose under Who Should I Start and the trade calculator.
 * Those sections are the part of each page a crawler reads, and they had
 * been plain headings over plain paragraphs, with nothing to tell one
 * section from the next at a glance. The tile gives every section a visible
 * start.
 *
 * The icon tile is aria-hidden. The eyebrow is NOT: it is visible text, and a
 * screen reader following the pointer finds nothing at all on an aria-hidden
 * word. Heading navigation reads only the h2, which is what the section's
 * aria-labelledby points at, so exposing the eyebrow costs one short line in
 * linear reading and nothing else.
 *
 * Eyebrow text uses a lighter step of its tone (EYEBROW below). Brand purple
 * at 11px measures about 4.3:1 on a purple-tinted panel, under AA; purple-400
 * clears it comfortably.
 *
 * Presentational server component.
 */

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

const TONES = {
  cyan: "text-accent",
  purple: "text-violet-ink",
  success: "text-ink",
} as const;

export type FeatureTone = keyof typeof TONES;

/**
 * The icon in a flat square with a 2 px ink border, no fill. Exported on its
 * own for the step and callout rows that sit under a section header and want
 * the same mark at a smaller size.
 */
export function FeatureIconTile({
  icon: Icon,
  tone = "cyan",
  size = "lg",
}: {
  icon: LucideIcon;
  tone?: FeatureTone;
  size?: "lg" | "md" | "sm";
}) {
  const box =
    size === "lg" ? "h-12 w-12 sm:h-14 sm:w-14" : size === "md" ? "h-11 w-11" : "h-9 w-9";
  const glyph = size === "lg" ? "h-6 w-6 sm:h-7 sm:w-7" : size === "md" ? "h-5 w-5" : "h-4 w-4";
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none flex shrink-0 items-center justify-center border-2 border-line ${TONES[tone]} ${box}`}
    >
      <Icon className={glyph} strokeWidth={1.75} />
    </span>
  );
}

export function FeatureSectionHeader({
  id,
  icon,
  eyebrow,
  title,
  intro,
  tone = "cyan",
  layout = "inline",
}: {
  /** The h2's id, which the section's aria-labelledby points at. */
  id: string;
  icon: LucideIcon;
  eyebrow?: string;
  title: ReactNode;
  intro?: ReactNode;
  tone?: FeatureTone;
  /** "inline" puts the tile beside the heading; "stacked" puts it above, for a narrow column. */
  layout?: "inline" | "stacked";
}) {
  return (
    <div className={`ss-section ${layout === "inline" ? "flex items-start gap-4 sm:gap-5" : ""}`}>
      <FeatureIconTile icon={icon} tone={tone} />
      <div className={layout === "inline" ? "min-w-0 flex-1" : "mt-4"}>
        {eyebrow && <p className="ss-kicker">{eyebrow}</p>}
        <h2
          id={id}
          className={`ss-display scroll-mt-24 text-[32px] text-ink sm:text-[40px] ${
            eyebrow ? "mt-2" : ""
          }`}
        >
          {title}
        </h2>
        {intro && <p className="mt-3 max-w-[70ch] text-[17px] leading-normal text-ink">{intro}</p>}
      </div>
    </div>
  );
}
