import type { Route } from "next";
import Link from "next/link";
import { mockLeagueHref } from "@/lib/mock-draft/league-setup";

/**
 * The masthead's way into a mock draft set up like this league (mock draft
 * design spec 5, section 1). LeagueShell decides whether it is drawn, and it is
 * a child of the masthead's facts grid. Under md it is a full width row and from
 * 2xl a third column. In between, its box drops away (`contents`): the button is
 * the first cell of the last row, and the line sits over "Last updated" beside
 * it, so the header is no taller. Not prefetched: opening the setup page counts
 * against a limit.
 */
export function MockLeagueEntry({ sleeperLeagueId }: { sleeperLeagueId: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 md:max-2xl:contents 2xl:border-l 2xl:border-line-soft 2xl:pl-6">
      {/* The negative margin carries the rule over the gap between the two cells. */}
      <div className="border-line-soft md:max-2xl:row-span-2 md:max-2xl:-mr-6 md:max-2xl:mt-3 md:max-2xl:border-t md:max-2xl:pr-6 md:max-2xl:pt-2.5">
        <Link
          href={mockLeagueHref(sleeperLeagueId) as Route}
          prefetch={false}
          aria-describedby="mock-league-help"
          className="ss-btn ss-btn-violet w-full"
        >
          Mock This League
        </Link>
      </div>
      <p
        id="mock-league-help"
        className="border-line-soft text-sm text-ink-muted md:max-2xl:col-span-2 md:max-2xl:mt-3 md:max-2xl:border-t md:max-2xl:pt-2.5 md:max-2xl:leading-5"
      >
        Practice a startup draft with this league&apos;s settings.
      </p>
    </div>
  );
}
