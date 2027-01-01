/**
 * Shared empty / loading / error blocks for On The Clock. Brand-consistent with
 * the rest of the site (League Pulse / FAAB): ruled empty blocks, a
 * role="status" loading block, and a role="alert" danger block. No color-only
 * state: every block carries text.
 */

import { Loader2, AlertTriangle, Inbox, Hourglass, type LucideIcon } from "lucide-react";

/** Why a draft saved before grades existed shows none, on both screens that would. */
export const NEVER_REGRADED =
  "Its results are frozen as computed, so it will not be regraded. New drafts are graded automatically.";

export function LoadingCard({ label = "Loading draft..." }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-t border-line p-6 text-sm text-ink-muted"
    >
      <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none text-accent" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorCard({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-t border-line p-4 text-sm text-signal-danger"
    >
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <p>{message}</p>
    </div>
  );
}

type HeadingLevel = 2 | 3 | 4;

/**
 * The title is a real heading, not a styled paragraph.
 *
 * These cards frequently ARE the whole panel: a tab that has nothing to show yet
 * renders one and nothing else. As a paragraph, that left the panel with no
 * heading at all, so pressing H or opening the headings list inside it found
 * nothing, which is exactly the state a user is in while they wait for a draft
 * to start.
 */
export function EmptyCard({
  title,
  body,
  headingLevel = 2,
}: {
  title: string;
  body: string;
  headingLevel?: HeadingLevel;
}) {
  const Heading = (`h${headingLevel}` as const) as "h2" | "h3" | "h4";
  return (
    <div className="flex items-start gap-4 py-12">
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center text-ink">
        <Inbox className="h-6 w-6" />
      </span>
      <div>
        <Heading className="ss-display text-[26px] text-ink">{title}</Heading>
        <p className="mt-2 text-base leading-normal text-ink-muted">{body}</p>
      </div>
    </div>
  );
}

/**
 * "Nothing has happened yet", for the three tabs that only have an answer once
 * picks start landing.
 *
 * Distinct from EmptyCard on purpose. An empty state says the data is missing;
 * this one says the data does not exist yet and names exactly what will make it
 * appear. Before it existed, a pre-draft room showed a full set of awards
 * reading "Up for grabs", a grade table of zeroes, and a Draft Pulse ranking of
 * teams with nothing on them, all of which look like real answers.
 *
 * `points` lists what WILL be here, so the tab still sells itself while it
 * waits. Presentational only.
 */
export function NotStartedCard({
  eyebrow,
  title,
  body,
  points = [],
  icon: Icon = Hourglass,
  headingLevel = 2,
}: {
  eyebrow: string;
  title: string;
  body: string;
  /** What this tab will show once the draft is under way. */
  points?: string[];
  icon?: LucideIcon;
  headingLevel?: HeadingLevel;
}) {
  // A real heading, for the same reason as EmptyCard above: this card is often
  // the entire contents of a view.
  const Heading = (`h${headingLevel}` as const) as "h2" | "h3" | "h4";
  return (
    <div className="py-12">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center text-ink">
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="ss-kicker">{eyebrow}</p>
          <Heading className="ss-display mt-1 text-[30px] text-ink sm:text-[36px]">{title}</Heading>
          <p className="mt-3 max-w-2xl text-base leading-normal text-ink-muted">{body}</p>
          {points.length > 0 && (
            <ul role="list" className="mt-4 space-y-1.5">
              {points.map((point) => (
                <li key={point} className="flex items-start gap-2 text-sm text-ink-muted">
                  <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-ink" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
