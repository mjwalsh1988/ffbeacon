import Image from "next/image";
import Link from "next/link";
import type { DraftJobLeague, DraftJobState } from "@/components/league-shell/draft-job";
import { LeagueRailSections } from "@/components/league-shell/league-rail-sections";
import { readDraftJobState } from "@/components/league-shell/read-draft-job";
import { readPlusMark } from "@/components/league-shell/read-plus-mark";
import { leaguePath as buildLeaguePath } from "@/lib/league-links";
import type { LockedLeaguePage } from "@/lib/league-locked-pages";
import { loadSiteLayout } from "@/lib/site-layout/settings";

/** The one line under the buttons, shared with the inline panel. */
export const SIGN_IN_FREE_LINE =
  "It is free. You come straight back to this page, and you never type your Sleeper name again.";

/** The admin switch for the league jobs rail entry, and where the league's
 *  Draft page is linked from. A failed read means off. */
async function readLeagueJobs(
  draftLeague: DraftJobLeague | undefined,
): Promise<{ jobs: boolean; draft: DraftJobState }> {
  try {
    const { cockpit } = await loadSiteLayout();
    return {
      jobs: cockpit.leagueJobs === true,
      draft: await readDraftJobState(cockpit, draftLeague),
    };
  } catch {
    return { jobs: false, draft: "none" };
  }
}

/**
 * What a signed-out reader sees in place of a league page that needs an
 * account (lib/league-locked-pages.ts).
 *
 * It keeps the league's sections in the site rail and names the league, so a
 * reader who followed a shared link knows where they landed and can still open
 * the public parts. The box says what the page holds (three rows), offers the
 * two ways in, and shows the page's own share image when it has one: that
 * picture is what the person who shared the link wanted seen.
 *
 * The login page has no parameter that opens it on the create-account form,
 * so both buttons go to the same address.
 *
 * Same shell as components/league-view-refused.tsx. This one is not an alert:
 * nothing went wrong, so it is a plain region with a heading. Signed-out
 * readers only, so the rail is always told it is showing a guest.
 */
export async function LeagueSignInNotice({
  sleeperLeagueId,
  leagueName,
  draftLeague,
  page,
  shareImagePath,
  returnQuery = "",
}: {
  sleeperLeagueId: string;
  /** Null when we hold no row for this league yet. */
  leagueName: string | null;
  /** The stored facts that place the Draft link in the menu. */
  draftLeague?: DraftJobLeague;
  page: LockedLeaguePage;
  /** The page's own share image, when it has one. */
  shareImagePath: string | null;
  /** The already validated query string to come back to, with its leading ?. */
  returnQuery?: string;
}) {
  const [{ jobs, draft }, plus] = await Promise.all([readLeagueJobs(draftLeague), readPlusMark()]);
  const leaguePath = buildLeaguePath(sleeperLeagueId);
  const returnTo = buildLeaguePath(sleeperLeagueId, `${page.path}${returnQuery}`);
  const loginHref = `/login?next=${encodeURIComponent(returnTo)}`;
  const title = leagueName ? `${page.label} for ${leagueName}` : page.label;

  return (
    <main id="main" className="w-full">
      {leagueName ? (
        <LeagueRailSections
          sleeperLeagueId={sleeperLeagueId}
          leagueName={leagueName}
          activeTab={page.tab}
          viewer={null}
          jobs={jobs}
          guest
          draft={draft}
          plusMark={plus.mark}
          paywallOn={plus.paywallOn}
        />
      ) : null}
      <div className="ss-page ss-page-y flex min-h-[60vh] flex-col justify-center">
        <section
          aria-labelledby="league-sign-in-title"
          className="w-full max-w-[720px] border-2 border-ink px-5 py-6 sm:px-7"
        >
          <p className="ss-kicker mb-2">{page.kicker ?? "Free account needed"}</p>
          <h1
            id="league-sign-in-title"
            className="ss-display text-[clamp(32px,5vw,52px)] text-ink"
          >
            {title}
          </h1>
          <p className="mt-3 text-[17px] leading-relaxed text-ink-muted">{page.summary}</p>
          <ul className="mt-5 border-t border-line">
            {page.highlights.map((line) => (
              <li
                key={line}
                className="border-b border-line py-3 text-[16px] leading-snug text-ink"
              >
                {line}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-violet min-h-11">
              Create a free account
            </Link>
            <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-outline min-h-11">
              Sign in
            </Link>
          </div>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">{page.footnote ?? SIGN_IN_FREE_LINE}</p>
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
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line pt-4">
            <Link
              href={leaguePath}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-[15px] text-ink underline underline-offset-4"
            >
              League overview
            </Link>
            <Link
              href={buildLeaguePath(sleeperLeagueId, "?tab=teams")}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-[15px] text-ink underline underline-offset-4"
            >
              Teams and rosters
            </Link>
          </div>
          <p className="text-sm leading-relaxed text-ink-subtle">
            The league overview, every roster and the transaction log are open
            to everyone.
          </p>
        </section>
        {page.after ? <div className="w-full max-w-[720px]">{page.after}</div> : null}
      </div>
    </main>
  );
}
