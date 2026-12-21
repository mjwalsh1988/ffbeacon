import Image from "next/image";
import Link from "next/link";
import { LeagueRailSections } from "@/components/league-shell/league-rail-sections";
import { leaguePath as buildLeaguePath } from "@/lib/league-links";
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
  const leaguePath = buildLeaguePath(sleeperLeagueId);
  const returnTo = buildLeaguePath(sleeperLeagueId, `${page.path}${returnQuery}`);
  const title =
    page.id === "matchup"
      ? "Sign in to see this matchup"
      : `Sign in to see ${page.label}`;

  const secondary =
    "ss-btn ss-btn-outline";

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
      <div className="ss-page ss-page-y flex min-h-[60vh] flex-col justify-center">
        <section
          aria-labelledby="league-sign-in-title"
          className="w-full"
        >
          <p className="ss-kicker mb-2">
            {leagueName ?? "League Pulse"}
          </p>
          <h1
            id="league-sign-in-title"
            className="ss-display text-[clamp(36px,6vw,64px)] text-ink"
          >
            {title}
          </h1>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted">{page.summary}</p>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted">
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
              className="mt-6 h-auto w-full max-w-2xl border border-line"
            />
          ) : null}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href={`/login?next=${encodeURIComponent(returnTo)}`}
              prefetch={false}
              className="ss-btn ss-btn-violet"
            >
              Sign in or create a free account
            </Link>
            <Link href={leaguePath} prefetch={false} className={secondary}>
              League overview
            </Link>
            <Link href={buildLeaguePath(sleeperLeagueId, "?tab=teams")} prefetch={false} className={secondary}>
              Teams and rosters
            </Link>
          </div>
          <p className="mt-6 max-w-md text-sm leading-relaxed text-ink-subtle">
            The league overview, every roster and the transaction log are open
            to everyone.
          </p>
        </section>
      </div>
    </main>
  );
}
