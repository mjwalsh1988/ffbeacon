/**
 * A team that has been chopped out of its league, said in place of a lineup or
 * a projection it can no longer have.
 *
 * The axe is decorative and marked as such, as on ChopCard. The heading and the
 * sentence under it carry all of the meaning.
 *
 * Server component: presentation over data the caller resolved.
 */

import type { ReactNode } from "react";
import { Axe } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";

export function ChoppedState({
  week,
  teamName,
  own,
  headingLevel = 2,
  lineupPage = false,
  children,
}: {
  week: number;
  teamName: string;
  /** True when the team is the reader's own. */
  own: boolean;
  headingLevel?: 2 | 3;
  /** True on Lineups only: elsewhere a lineup is off topic. */
  lineupPage?: boolean;
  children?: ReactNode;
}) {
  const title = own
    ? `You were chopped in week ${week}`
    : `${teamName} was chopped in week ${week}`;

  return (
    <Panel
      eyebrow="Chopped league"
      title={title}
      headingLevel={headingLevel}
      bodyClassName="py-4"
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center text-violet-ink sm:h-14 sm:w-14"
        >
          <Axe className="h-6 w-6 sm:h-7 sm:w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="max-w-[65ch] text-sm leading-relaxed text-ink-muted">
            {!own
              ? "This team is out of the league, so it has no projection."
              : lineupPage
                ? "Your season in this league is over, so there is no lineup to set and no projection for your team."
                : "Your season in this league is over."}
          </p>
          {children}
        </div>
      </div>
    </Panel>
  );
}
