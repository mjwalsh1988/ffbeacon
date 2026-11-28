import Image from "next/image";
import Link from "next/link";
import { LeagueRailSections } from "@/components/league-shell/league-rail-sections";
import type { LockedLeaguePage } from "@/lib/league-locked-pages";

/**
 * What a signed-out reader sees in place of a league page that needs an
 * account (lib/league-locked-pages.ts).
 *
 * It keeps the league's sections in the site rail and names the league, so a
 * reader who followed a shared link knows where they landed and can still open
 * the public parts. When the page has a share image of its own, the notice
 * shows it: that picture is what the person who shared the link wanted seen.
 *
 * Same shell as components/league-view-refused.tsx. This one is not an alert:
 * nothing went wrong, so it is a plain region with a heading.
 */
export function LeagueSignInNotice({
  sleeperLeagueId,
  leagueName,
  page,
  shareImagePath,
  returnQuery = "",
}: {
  sleeperLeagueId: string;
  /** Null when we hold no row for this league yet. */
  leagueName: string | null;
  page: LockedLeaguePage;
  /** The page's own share image, when it has one. */
  shareImagePath: string | null;
  /** The already validated query string to come back to, with its leading ?. */
  returnQuery?: string;
}) {
  const leaguePath = `/leagues/${sleeperLeagueId}`;
  const returnTo = `${leaguePath}${page.path}${returnQuery}`;
  const title =
    page.id === "matchup"
      ? "Sign in to see this matchup"
      : `Sign in to see ${page.label}`;

  const secondary =
    "inline-flex min-h-11 items-center gap-1.5 rounded-card border border-ink-subtle bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-brand-cyan hover:text-brand-cyan focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan";

  return (
    <main id="main" className="w-full">
      {leagueName ? (
        <LeagueRailSections
          sleeperLeagueId={sleeperLeagueId}
          leagueName={leagueName}
          activeTab={page.tab}
          viewer={null}
        />
      ) : null}
      <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
        <section
          aria-labelledby="league-sign-in-title"
          className="w-full rounded-modal border border-line-accent bg-surface-elevated px-6 py-9 text-center shadow-2xl shadow-black/40 sm:px-8"
        >
          <p className="mb-2 text-sm font-medium uppercase tracking-wider text-brand-cyan">
            {leagueName ?? "League Pulse"}
          </p>
          <h1
            id="league-sign-in-title"
            className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
          >
            {title}
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-ink-muted">{page.summary}</p>
          <p className="mx-auto mt-3 max-w-md text-sm text-ink-muted">
            This page needs a free FF Beacon account. Sign in or create one and
            you will come straight back here.
          </p>
          {shareImagePath ? (
            <Image
              src={shareImagePath}
              alt={
                leagueName
                  ? `Share image for ${page.label.toLowerCase()} in ${leagueName}.`
                  : `Share image for ${page.label.toLowerCase()}.`
              }
              width={1200}
              height={630}
              unoptimized
              className="mx-auto mt-6 h-auto w-full rounded-card border border-line"
            />
          ) : null}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={`/login?next=${encodeURIComponent(returnTo)}`}
              prefetch={false}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-card bg-beacon px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
            >
              Sign in or create a free account
            </Link>
            <Link href={leaguePath} prefetch={false} className={secondary}>
              League overview
            </Link>
            <Link href={`${leaguePath}?tab=teams`} prefetch={false} className={secondary}>
              Teams and rosters
            </Link>
          </div>
          <p className="mx-auto mt-5 max-w-md text-xs text-ink-subtle">
            The league overview, every roster and the transaction log are open
            to everyone.
          </p>
        </section>
      </div>
    </main>
  );
}
