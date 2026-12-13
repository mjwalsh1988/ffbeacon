/**
 * The title block of a guide: a kicker, then the title at poster size across
 * the full width, then the summary and the byline side by side under a rule.
 *
 * It takes the same props as PageMasthead so a guide page swaps one for the
 * other. The title is the page's h1. A guide sits in the 780 px reading column,
 * so a short title runs at 48 to 96 px and a longer one steps down in two
 * stages, and a sentence-length title fits two or three lines instead of
 * filling the screen. The summary is 22 px medium and the byline slot is set in the small
 * mono label. Presentational server component.
 */

import type { ReactNode } from "react";
import type { MastheadChip, MastheadStat } from "@/components/app-shell/page-masthead";

const CHIP_TONES: Record<NonNullable<MastheadChip["tone"]>, string> = {
  plain: "",
  cyan: "ss-tag-ink",
  purple: "ss-tag-violet",
  success: "",
  warning: "ss-tag-lamp",
};

function titleSize(title: string): string {
  if (title.length <= 32) return "text-[clamp(48px,9.5vw,96px)]";
  if (title.length <= 64) return "text-[clamp(40px,6.5vw,72px)]";
  return "text-[clamp(34px,5vw,56px)]";
}

export function GuideMasthead({
  eyebrow,
  title,
  description,
  chips = [],
  stats = [],
  children,
  titleId = "page-masthead-title",
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  chips?: MastheadChip[];
  stats?: MastheadStat[];
  /** The byline and date. */
  children?: ReactNode;
  titleId?: string;
}) {
  return (
    <section aria-labelledby={titleId} className="pb-8 pt-9">
      <p className="ss-kicker">{eyebrow}</p>
      <h1
        id={titleId}
        className={`ss-display mt-3 tracking-[-0.015em] ${titleSize(title)}`}
      >
        {title}
      </h1>
      {chips.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <span key={chip.label} className={`ss-tag ${CHIP_TONES[chip.tone ?? "plain"]}`}>
              {chip.label}
            </span>
          ))}
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-start gap-x-14 gap-y-4">
        {description && (
          <div className="min-w-0 flex-[2_1_520px] text-[19px] font-medium leading-relaxed">
            {description}
          </div>
        )}
        {children && (
          <div className="ss-label min-w-0 flex-[1_1_220px] border-t border-line-soft pt-3 text-ink-muted">
            {children}
          </div>
        )}
      </div>
      {stats.length > 0 && (
        <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
          {stats.map((stat) => (
            <div key={stat.label} className="flex min-w-[5rem] flex-col">
              <dt className="ss-label order-2 mt-1 text-ink-muted">{stat.label}</dt>
              <dd className="ss-display text-[44px] sm:text-[52px]">{stat.value}</dd>
              {stat.detail && (
                <dd className="order-3 mt-1 text-[13px] text-ink-muted">{stat.detail}</dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
