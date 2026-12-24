/**
 * PageMasthead: the block that opens every page, so a tool, a ranking board, an
 * article index, and a league all announce themselves the same way.
 *
 * Anatomy: a kicker naming the area, the page title in the display face (8 px
 * under the kicker), a plain sentence saying what the page is for (16 px under
 * the title), a row of square tags, optional actions, and an optional row of
 * summary figures (a big number over a small label, no tiles, no borders). No
 * rule above or below it.
 *
 * The title is the page's h1. A page that renders this must not render a second
 * one; sub-sections step down to h2.
 *
 * Presentational server component. Every tag carries words, so nothing here is
 * color-only, and the stat row keeps every readout at every width (it wraps
 * rather than dropping any of them on the small layout).
 */

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { MastheadCard, MASTHEAD_TITLE_SIZE } from "./masthead-card";

export type MastheadStat = {
  label: string;
  value: string;
  /** One short line under the value, when the number needs context. */
  detail?: string;
  accent?: "cyan" | "purple" | "plain";
};

export type MastheadChip = {
  label: string;
  icon?: LucideIcon;
  tone?: "plain" | "cyan" | "purple" | "success" | "warning";
};

export function PageMasthead({
  eyebrow,
  title,
  titleLabel,
  description,
  chips = [],
  stats = [],
  actions,
  children,
  titleId = "page-masthead-title",
  headingLevel = "h1",
}: {
  /** The area this page belongs to, e.g. "Tools" or "The Beacon Brief". */
  eyebrow: string;
  title: ReactNode;
  /** The h1 read as one phrase, when the title holds markup. */
  titleLabel?: string;
  description?: ReactNode;
  chips?: MastheadChip[];
  stats?: MastheadStat[];
  /** Buttons or links pinned to the masthead, under the description. */
  actions?: ReactNode;
  /** Anything extra that belongs inside the block, below everything else. */
  children?: ReactNode;
  titleId?: string;
  /** Drop to h2 only where the page's h1 is genuinely somewhere else. */
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;

  return (
    <MastheadCard labelledBy={titleId}>
      <div className="ss-masthead-grid">
        <div className="min-w-0">
          <p className="ss-kicker">{eyebrow}</p>
          <Heading
            id={titleId}
            aria-label={titleLabel}
            className={`beacon-page-title mt-2 ${MASTHEAD_TITLE_SIZE}`}
          >
            {title}
          </Heading>
          {description && <div className="ss-lede mt-4">{description}</div>}
          {chips.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <Chip key={chip.label} {...chip} />
              ))}
            </div>
          )}
          {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
        </div>

        {stats.length > 0 && (
          <dl className="ss-masthead-stats flex flex-wrap gap-x-10 gap-y-6">
            {stats.map((stat) => (
              <Stat key={stat.label} {...stat} />
            ))}
          </dl>
        )}
      </div>
      {children && <div className="mt-6">{children}</div>}
    </MastheadCard>
  );
}

const CHIP_TONES: Record<NonNullable<MastheadChip["tone"]>, string> = {
  plain: "",
  cyan: "ss-tag-ink",
  purple: "ss-tag-violet",
  success: "",
  warning: "ss-tag-lamp",
};

function Chip({ label, icon: Icon, tone = "plain" }: MastheadChip) {
  return (
    <span
      className={`ss-tag inline-flex items-center gap-1.5 ${CHIP_TONES[tone]}`}
    >
      {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5" />}
      {label}
    </span>
  );
}

const STAT_ACCENTS: Record<NonNullable<MastheadStat["accent"]>, string> = {
  cyan: "text-accent",
  purple: "text-violet-ink",
  plain: "text-ink",
};

function Stat({ label, value, detail, accent = "plain" }: MastheadStat) {
  return (
    <div className="flex min-w-[5rem] flex-col">
      <dt className="ss-label order-2 mt-2 text-ink-muted">{label}</dt>
      <dd
        className={`ss-display text-[36px] sm:text-[44px] ${STAT_ACCENTS[accent]}`}
      >
        {value}
      </dd>
      {detail && <dd className="order-3 mt-1 text-[13px] leading-snug text-ink-muted">{detail}</dd>}
    </div>
  );
}
