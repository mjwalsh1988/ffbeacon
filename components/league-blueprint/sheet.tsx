/**
 * The report card sheet: the one document every Team Blueprint section is
 * written on.
 *
 * A blueprint is one document somebody wrote about one
 * team, so it is ONE sheet: a letterhead, then numbered sections divided
 * by full-width rules, each with its number and title in a left margin column
 * and its content in the body column (single column below lg, where the
 * margin becomes a heading row). Inside a section nothing is boxed: lists are
 * ruled rows and figures sit on the sheet.
 *
 * Headings are real: the letterhead title and every section title are h2, so
 * the outline under the league's h1 reads as the document's table of
 * contents. The section number is text, read as part of the heading.
 */

import type { ReactNode } from "react";

/** The whole document. */
export function Sheet({
  children,
  labelledBy,
  contained = false,
}: {
  children: ReactNode;
  labelledBy: string;
  /** Lay the sections out by the sheet's own width, not the screen's. */
  contained?: boolean;
}) {
  return (
    <article
      aria-labelledby={labelledBy}
      className={`mt-8 ${contained ? "ss-sheet-contained" : ""}`}
    >
      {children}
    </article>
  );
}

/**
 * One numbered section. The margin column carries the number, the title and
 * the helper sentence; the body column carries everything else. The rule
 * above each section is the division a reader's eye uses to find the next
 * heading, and it runs the full width of the sheet.
 */
export function SheetSection({
  id,
  number,
  title,
  helper,
  children,
  bodyClassName = "",
}: {
  id: string;
  /** "01" to "12", drawn before the title and read as part of the heading. */
  number: string;
  title: string;
  helper?: string;
  children: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="ss-sheet-section border-t border-line py-8"
    >
      <div className="ss-sheet-margin min-w-0">
        <h2 id={`${id}-title`} className="flex items-baseline gap-3 ss-display text-[28px] sm:text-[32px]">
          <span className="ss-kicker">{number}</span>
          <span>{title}</span>
        </h2>
        {helper && <p className="mt-2 text-sm leading-relaxed text-ink-muted">{helper}</p>}
      </div>
      <div className={`ss-sheet-body min-w-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/**
 * A labeled line in a definition list, with a dotted leader between the
 * label and the value the way a printed form draws one. The leader is the
 * dt's own ::after, so the dl holds nothing but dt and dd.
 */
export function Leader({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2 py-2">
      <dt className="flex min-w-0 flex-1 items-baseline ss-label font-semibold text-ink-subtle after:ml-2 after:min-w-6 after:flex-1 after:border-b after:border-dotted after:border-line after:content-['']">
        {label}
      </dt>
      <dd className="max-w-[70%] break-words text-right text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

/** A ruled list: rows divided by hairlines, no box around them. */
export const RULED = "divide-y divide-line-soft";

/** A thin drawn bar under a figure, filled to a fraction of its track. The track is a quiet fill, never an outline. */
export function Bar({ fraction, tone = "beacon", className = "" }: { fraction: number; tone?: "beacon" | "muted" | "warning" | "positive"; className?: string }) {
  const width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10}%`;
  const fill =
    tone === "warning" ? "bg-flare-ink" : "bg-violet-ink";
  return (
    <span aria-hidden="true" className={`block h-1.5 w-full overflow-hidden bg-wash ${className}`}>
      <span className={`block h-full ${fill}`} style={{ width }} />
    </span>
  );
}
