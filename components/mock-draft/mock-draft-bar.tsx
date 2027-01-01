/**
 * The bar that points a reader at the Mock Draft Room (design spec 2, B2), with
 * the look of the League Pulse bars. Draws nothing while the mock draft switch
 * is off or cannot be read. A line that promises a grade is said only while the
 * grades switch is known to be on. Server component.
 *
 * The thin form is for the home page: a violet band inside the page column. The
 * focus outline token is violet by day, so inside the band it is set to the
 * band's own ink.
 */

import type { ReactElement } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ArrowRight } from "lucide-react";
import { MOCK_DRAFT_HREF } from "@/lib/listed-tools";
import { MOCK_DRAFT_BAR_COPY, type MockDraftBarPlacement } from "@/lib/mock-draft/bar-copy";
import { isMockDraftListed } from "@/lib/mock-draft/listed";
import { BoardStrip } from "./board-strip";
import { gradesOn } from "./grades-on";

export async function MockDraftBar({
  placement,
  headingLevel: Heading = "h2",
  thin = false,
  className = "",
}: {
  placement: MockDraftBarPlacement;
  headingLevel?: "h2" | "h3";
  thin?: boolean;
  className?: string;
}): Promise<ReactElement | null> {
  if (!(await isMockDraftListed())) return null;
  const { kicker, heading, button, ...words } = MOCK_DRAFT_BAR_COPY[placement];
  const line =
    words.lineWithoutGrades && !(await gradesOn()) ? words.lineWithoutGrades : words.line;
  const headingId = `mock-draft-bar-${placement}-heading`;
  const link = (tone: string) => (
    <Link href={MOCK_DRAFT_HREF as Route} className={`ss-btn ${tone} min-h-11 w-full shrink-0`}>
      {button}
      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
    </Link>
  );

  if (thin) {
    return (
      <div className={`ss-page ${className}`}>
        <section
          aria-labelledby={headingId}
          className="grid gap-3 border-y border-line bg-violet px-4 py-3 text-on-violet [--c-focus:var(--c-on-violet)] sm:px-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-x-6 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-8"
        >
          <BoardStrip />
          <div className="min-w-0">
            <p className="ss-kicker text-lamp">{kicker}</p>
            <Heading id={headingId} className="ss-display mt-1 text-[24px] text-on-violet sm:text-[28px]">
              {heading}
            </Heading>
            <p className="mt-1 text-sm leading-relaxed text-on-violet">{line}</p>
          </div>
          <div className="sm:col-span-2 lg:col-span-1 lg:justify-self-end">{link("ss-btn-lamp lg:w-auto")}</div>
        </section>
      </div>
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      // No bottom padding: the block after the bar brings its own space.
      className={`border-t border-line pt-6 ${className}`}
    >
      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-x-6 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <BoardStrip />
        <div className="min-w-0">
          <p className="ss-kicker">{kicker}</p>
          <Heading id={headingId} className="mt-2 text-[18px] font-bold leading-snug tracking-tight text-ink">
            {heading}
          </Heading>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{line}</p>
        </div>
        <div className="sm:col-span-2 md:col-span-1">{link("ss-btn-violet sm:w-auto")}</div>
      </div>
    </section>
  );
}
