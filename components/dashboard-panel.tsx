/**
 * Dashboard Panel: a SECTION, not a card. One mid rule opens it (.ss-section,
 * 24 px above the title), then a header (kicker eyebrow, display-face heading,
 * helper line, optional action at the right) and the body 24 px below with no
 * border, background or side padding. Panels stacked down a page sit 48 to
 * 64 px apart (.ss-stack on their parent).
 * Headings are real <h2>/<h3>/<h4> elements so the dashboard keeps a correct,
 * navigable outline.
 *
 * Server component (no client hooks): purely presentational so it can be used
 * directly inside the server-rendered league pages. Color is always paired with
 * text, so nothing here is color-only.
 */

import type { ReactNode } from "react";

type HeadingLevel = 2 | 3 | 4;

/** The one size each heading level is set at, wherever a Panel is used. */
const HEADING_SIZE: Record<HeadingLevel, string> = {
  2: "text-[28px] sm:text-[32px]",
  3: "text-[22px] sm:text-[24px]",
  4: "text-[18px] sm:text-[20px]",
};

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
  headingFocusable = false,
  as = "section",
  children,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  helper?: string;
  action?: ReactNode;
  /** Accepted for old callers; the Signal Sheet has no glow, so it does nothing. */
  glow?: boolean;
  headingLevel?: HeadingLevel;
  className?: string;
  bodyClassName?: string;
  /**
   * Adds tabIndex={-1} to the heading so an in-page anchor link (`href="#{id}-
   * title"`) can move keyboard/screen-reader focus to this panel's heading,
   * not merely scroll the viewport to it. Off by default: most panels are not
   * anchor targets, and a heading is not normally in the tab order.
   */
  headingFocusable?: boolean;
  /**
   * "section" (the default) renders a <section aria-labelledby>, which a
   * screen reader announces as a region landmark. Every existing caller gets
   * this unchanged. Pass "div" when the panel already sits inside another
   * element that carries the same accessible name (an <article
   * aria-labelledby> wrapper, for example): the heading still renders as a
   * real heading, so heading navigation is unaffected, but the div carries
   * no aria-labelledby and adds no landmark of its own. This is how a grid of
   * many Panel-shaped cards avoids adding one region per card.
   */
  as?: "section" | "div";
  children: ReactNode;
}) {
  const Heading = (`h${headingLevel}` as const) as "h2" | "h3" | "h4";
  const titleId = id ? `${id}-title` : undefined;
  const Container = as;
  return (
    <Container
      id={id}
      aria-labelledby={as === "section" ? titleId : undefined}
      className={`ss-section ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {eyebrow && <p className="ss-kicker">{eyebrow}</p>}
          <Heading
            id={titleId}
            tabIndex={headingFocusable ? -1 : undefined}
            className={`ss-display ${eyebrow ? "mt-2" : ""} ${HEADING_SIZE[headingLevel]} text-ink`}
          >
            {title}
          </Heading>
          {helper && (
            <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
              {helper}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {/* A supplied bodyClassName REPLACES the default spacing (24 px). */}
      <div className={bodyClassName || "pt-6"}>{children}</div>
    </Container>
  );
}

/** A small labeled metric for the sidebar status panels: a display figure over a label. */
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
    accent === "purple"
      ? "text-violet-ink"
      : accent === "ink"
        ? "text-ink"
        : "text-accent";
  return (
    <div className="flex flex-col">
      <dt className="ss-label order-2 mt-1 text-ink-muted">{label}</dt>
      <dd className={`ss-display text-[32px] ${color}`}>{value}</dd>
    </div>
  );
}
