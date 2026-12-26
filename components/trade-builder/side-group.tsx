import type { ReactNode } from "react";

export type SideTone = "ink" | "violet";

/**
 * Per-side ink. Color is never the only cue: each side keeps its heading.
 */
const TONE_CLASS: Record<SideTone, string> = {
  ink: "text-ink",
  violet: "text-violet-ink",
};

export interface SideGroupProps {
  /** Unique on the page. The section is labeled by the heading with this id. */
  headingId: string;
  /** The side's name, such as "Side A" or "You send". */
  heading: string;
  tone: SideTone;
  /** Decorative mark before the heading, a letter or an icon. Hidden from
   * assistive technology, so it must repeat something the heading says. */
  marker?: ReactNode;
  /** Which half this is. The second one carries the dividing rule. */
  placement: "first" | "second";
  /** The width the pair goes side by side at. Match it on the container. */
  splitAt?: "md" | "lg";
  /** Such as "2 assets". */
  count?: string;
  /** What fills the side: a search box, a team select, a team name. */
  controls?: ReactNode;
  /** Accessible name of the asset list. */
  listLabel: string;
  /** Shown in place of the rows when `isEmpty`. */
  emptyText: string;
  isEmpty: boolean;
  /** AssetRow elements. Each renders its own list item. */
  children?: ReactNode;
  /** Left out or null when there is no total to show. */
  total?: {
    label: string;
    value: string;
    /** Not a figure, so set smaller. */ words?: boolean;
  } | null;
  /** Anything below the total, such as add buttons or a note on a full side. */
  footer?: ReactNode;
}

/** Written out in full, because Tailwind only sees whole class names. */
const SPLIT_CLASS = {
  md: {
    first: "md:pr-6 lg:pr-8",
    second: "border-t border-line-soft md:border-l md:border-t-0 md:pl-6 lg:pl-8",
  },
  lg: {
    first: "lg:pr-8",
    second: "border-t border-line-soft lg:border-l lg:border-t-0 lg:pl-8",
  },
} as const;

/**
 * One side of a trade: a real section with a real heading, so the two halves
 * are two places a screen reader user can jump between.
 *
 * Put the pair in a `flex flex-col lg:flex-row` container, or
 * `md:flex-row` with `splitAt="md"`.
 */
export function SideGroup({
  headingId,
  heading,
  tone,
  marker,
  placement,
  splitAt = "lg",
  count,
  controls,
  listLabel,
  emptyText,
  isEmpty,
  children,
  total,
  footer,
}: SideGroupProps) {
  return (
    <section
      aria-labelledby={headingId}
      className={`min-w-0 flex-1 py-6 ${SPLIT_CLASS[splitAt][placement]}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id={headingId}
          tabIndex={-1}
          className={`ss-display flex items-center gap-2 text-[22px] sm:text-[24px] ${TONE_CLASS[tone]}`}
        >
          {marker && (
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center border border-current text-[18px]"
            >
              {marker}
            </span>
          )}
          {heading}
        </h3>
        {count && <span className="ss-label text-ink-muted">{count}</span>}
      </div>

      {controls && <div className="mt-3">{controls}</div>}

      <ul role="list" aria-label={listLabel} className="mt-3">
        {isEmpty ? (
          <li className="py-4 text-sm text-ink-muted">{emptyText}</li>
        ) : (
          children
        )}
      </ul>

      {total && (
        <div className="mt-4 flex items-end justify-between gap-3">
          <span className="ss-label text-ink-muted">{total.label}</span>
          <span
            className={`ss-display ${total.words ? "text-[24px] sm:text-[32px]" : "text-[56px] sm:text-[88px]"} ${TONE_CLASS[tone]}`}
          >
            {total.value}
          </span>
        </div>
      )}

      {footer && <div className="mt-4">{footer}</div>}
    </section>
  );
}
