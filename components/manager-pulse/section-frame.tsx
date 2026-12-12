/**
 * The wrapper every Manager Pulse report section renders inside.
 *
 * A `<section>` with `aria-labelledby` pointing at its own `<h2>`, matching the
 * house `Panel` pattern (`components/dashboard-panel.tsx`) but built fresh for
 * this feature because Manager Pulse needs two things Panel does not carry:
 * a `typeExclusive` label that folds into the heading itself, and a
 * `scroll-margin-top` so the in-page section nav (`components/manager-shell/`,
 * built by another agent) lands a jumped-to section below the sticky header
 * rather than under it.
 *
 * THERE IS NO SECTION NUMBER. Every card used to open with a "SECTION 5"
 * eyebrow above its own heading, which cost a line of vertical space per card
 * to tell a reader something the navigation rail beside them already says, in
 * an order that only exists because the plan document happens to list them
 * that way. The heading, its accent tick, and the sample note now share one
 * line.
 *
 * `typeExclusive` matters under the All lens. A section that exists for only
 * one game (dynasty pick trading, redraft churn) has to SAY so in its own
 * heading rather than silently vanishing, or a reader is left wondering where
 * a card went. The label is plain text inside the `<h2>`, not a separate
 * badge, so it is announced as part of the section's name rather than as a
 * decoration a screen reader user could miss.
 */

import type { ReactNode } from "react";

const TYPE_EXCLUSIVE_LABEL: Record<"dynasty" | "redraft", string> = {
  dynasty: "Dynasty only",
  redraft: "Redraft only",
};

export function SectionFrame({
  id,
  title,
  sampleNote,
  typeExclusive,
  isSample,
  children,
}: {
  /** Also the in-page nav anchor target. */
  id: string;
  title: string;
  /** A short, quiet line beside the title, e.g. "over 31 league-seasons". */
  sampleNote?: string;
  /** Appends a plain label to the heading when the section applies to one game only. */
  typeExclusive?: "dynasty" | "redraft";
  /** Kept so callers compile; sections are now one ruled style. */
  accent?: "purple" | "cyan";
  /** True on the guest sample report. Folds a plain-language disclaimer
   *  directly into this section's own `<h2>`, so a reader navigating by
   *  heading level hears it, rather than only in a wrapping region a heading
   *  jump can skip past. */
  isSample?: boolean;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="scroll-mt-6 border-t-3 border-line pt-3.5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id={headingId}
          className="ss-display flex min-w-0 flex-wrap items-baseline gap-x-2 text-[clamp(28px,4vw,40px)] text-ink"
        >
          {title}
          {typeExclusive && (
            <span className="align-middle text-xs font-semibold normal-case tracking-normal text-ink-subtle">
              ({TYPE_EXCLUSIVE_LABEL[typeExclusive]})
            </span>
          )}
          {isSample && (
            <span className="align-middle text-xs font-semibold normal-case tracking-normal text-accent">
              (Sample data, not a real manager)
            </span>
          )}
        </h2>
        {sampleNote && (
          <p className="text-[11px] leading-relaxed text-ink-subtle">{sampleNote}</p>
        )}
      </div>

      <div className="space-y-4 pb-2 pt-4">{children}</div>
    </section>
  );
}
