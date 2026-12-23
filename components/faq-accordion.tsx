/**
 * The question-and-answer list used under a tool page's "questions,
 * answered" heading.
 *
 * Native <details> and <summary>, so opening one needs no JavaScript and
 * the expanded state is announced by the browser itself. Each question is a
 * real h3 inside its summary, which keeps the page outline intact for a
 * reader navigating by heading, and matches the FAQPage JSON-LD built from
 * the same strings.
 *
 * Rows are separated by 1 px ink rules, with a 3 px rule above the list. The
 * number and the plus sign are decorative (aria-hidden). The plus turns into a
 * cross when the item is open, so the state reads without color.
 *
 * Presentational server component.
 */

import { Plus } from "lucide-react";

export type FaqAccordionItem = {
  question: string;
  answer: string;
};

export function FaqAccordion({ items }: { items: FaqAccordionItem[] }) {
  return (
    <div className="border-t border-line-soft">
      {items.map((item, index) => (
        <details key={item.question} className="group border-b border-line-soft">
          <summary className="ss-row-edge flex min-h-14 cursor-pointer list-none items-center gap-4 py-3 hover:bg-wash [&::-webkit-details-marker]:hidden">
            <span
              aria-hidden="true"
              className="ss-display min-w-[44px] text-[34px] text-accent"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3 className="min-w-0 flex-1 text-[17px] font-bold leading-snug text-ink">
              {item.question}
            </h3>
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center text-ink transition-transform group-open:rotate-45 motion-reduce:transition-none"
            >
              <Plus className="h-5 w-5" />
            </span>
          </summary>
          <div className="pb-6 sm:pl-[60px]">
            {/* The MEASURE is capped, not the block. An answer sits in the
                flexible column of its parent grid, so on a wide tool page it
                would otherwise run to about 180 characters a line, which is
                roughly twice a comfortable measure. Capping the block instead
                would pull its left edge away from everything above it, which is
                the thing that made these pages look like several pages. */}
            <p className="max-w-[70ch] text-[17px] leading-relaxed text-ink">
              {item.answer}
            </p>
          </div>
        </details>
      ))}
    </div>
  );
}
