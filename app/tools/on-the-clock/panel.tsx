"use client";

/**
 * Cockpit Panel: the shared paneled container that gives the On The Clock draft
 * room its dashboard look. A ruled section (a top rule, no box), a structured
 * header (eyebrow + heading + helper + optional action). The `glow` prop is
 * kept so callers need no change and draws nothing. Headings are real
 * <h2>/<h3>/<h4> elements so the dashboard has a correct, navigable outline.
 *
 * Purely presentational. No data, no motion.
 */

import type { ReactNode } from "react";

type HeadingLevel = 2 | 3 | 4;

export function Panel({
  id,
  eyebrow,
  title,
  helper,
  action,
  glow: _glow = false,
  headingLevel = 2,
  className = "",
  bodyClassName = "",
  children,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  helper?: string;
  action?: ReactNode;
  glow?: boolean;
  headingLevel?: HeadingLevel;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  const Heading = (`h${headingLevel}` as const) as "h2" | "h3" | "h4";
  const titleId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className={`border-t-3 border-line pt-3.5 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && (
            <p className="ss-kicker">
              {eyebrow}
            </p>
          )}
          <Heading id={titleId} className="ss-display mt-1 text-[26px] text-ink">
            {title}
          </Heading>
          {helper && <p className="mt-2 text-sm leading-normal text-ink-muted">{helper}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className={`py-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** A small labeled metric for the cockpit status panels: big accent number. */
export function StatReadout({
  label,
  value,
  accent = "cyan",
}: {
  label: string;
  value: string;
  accent?: "cyan" | "purple" | "ink";
}) {
  const color =
    accent === "purple" ? "text-violet-ink" : accent === "ink" ? "text-ink" : "text-accent";
  return (
    <div className="border-t border-line py-2 pr-3">
      <dt className="ss-label text-ink-subtle">{label}</dt>
      <dd className={`ss-fig mt-0.5 text-lg font-bold ${color}`}>{value}</dd>
    </div>
  );
}
