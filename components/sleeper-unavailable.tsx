import { RotateCw } from "lucide-react";

/**
 * Sleeper did not answer the league list request. That says nothing about how
 * many leagues the reader is in, so this is a retry state, never an empty
 * list and never "0 of 0".
 *
 * One copy for every page that asks Sleeper for a reader's leagues: the Free
 * Agent Finder and the cockpit home. `href` is the page to load again, and
 * `headingId` is the id the section is labelled by, so each page keeps its own.
 *
 * Server-safe, no hooks. The retry is a plain link: loading the page again is
 * the retry.
 */
export function SleeperUnavailable({
  href,
  headingId,
}: {
  href: string;
  headingId: string;
}) {
  return (
    <section
      aria-labelledby={headingId}
    >
      <h2
        id={headingId}
        className="ss-display text-[28px] text-flare-ink sm:text-[32px]"
      >
        Sleeper did not send your league list just now.
      </h2>
      <p className="mt-4 text-[17px] leading-relaxed text-ink-muted">
        That usually clears within a minute. Nothing about your leagues has
        changed.
      </p>
      <a href={href} className="ss-btn mt-6">
        <RotateCw aria-hidden="true" className="h-4 w-4" />
        Try again
      </a>
    </section>
  );
}
