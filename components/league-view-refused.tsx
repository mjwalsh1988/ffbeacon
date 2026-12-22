import type { ReactElement } from "react";
import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { after } from "next/server";
import { LeagueSignInNotice } from "@/components/league-sign-in-notice";
import { leagueReaderId, storedLeagueFacts } from "@/lib/league-reader";
import { leaguePath as buildLeaguePath } from "@/lib/league-links";
import type { LockedLeaguePage } from "@/lib/league-locked-pages";
import {
  LEAGUE_VIEW_WINDOW_SECONDS,
  claimLeagueView,
  type LeagueViewRefusalReason,
  type LeagueViewVerdict,
} from "@/lib/league-view-gate";
import { allowLeagueReadCache } from "@/lib/league-read-cache";
import { recordLeagueViewRefusal } from "@/lib/league-view-alerts";
import { recordAccountLeagueActivity } from "@/lib/account-tracking/league-activity";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";

/**
 * One verdict per request. A page asks at the top of its body, and anything
 * else in the same render that asks gets the same answer without a second
 * claim.
 */
const leagueViewVerdict = cache(
  async (sleeperLeagueId: string): Promise<LeagueViewVerdict> => {
    const requestHeaders = await headers();
    // A token that does not verify yields no id, and the reader is counted as
    // anonymous (lib/league-reader.ts).
    const userId = await leagueReaderId();
    // A suspended account gets the refusal page on every league page, and is turned away before the budget is asked so it spends none.
    // The answer comes from a set held in memory, not a database read per
    // view, and a failure there lets the reader through
    // (lib/account-tracking/suspension.ts).
    if (userId && (await isAccountSuspended(userId, (task) => after(task)))) {
      return { allowed: false, reason: "suspended" };
    }
    const verdict = await claimLeagueView(requestHeaders, sleeperLeagueId, userId);
    if (userId) {
      // The long-run count per account, for recognizing an account that walks
      // leagues. Buffered in memory and written at most every 30 seconds per
      // instance, after the response has gone out. It never throws
      // (lib/account-tracking/league-activity.ts). "unavailable" is the
      // database not answering, which is not a cap turning anyone away.
      const refused = !verdict.allowed && verdict.reason !== "unavailable";
      try {
        after(() => recordAccountLeagueActivity({ userId, sleeperLeagueId, refused }));
      } catch {
        // Tracking is never a reason for a league page to fail.
      }
    }
    // A counted signed-out view may answer repeat reads from memory
    // (lib/league-read-cache.ts). A member always reads live.
    if (!userId && verdict.allowed) allowLeagueReadCache(sleeperLeagueId);
    if (!verdict.allowed) {
      // Counted for the owner's alert email (lib/league-view-alerts.ts), after
      // the response has gone out so a refused reader never waits on it. It
      // never throws.
      const { reason } = verdict;
      after(() =>
        recordLeagueViewRefusal({ reason, sleeperLeagueId, signedIn: userId !== null }),
      );
    }
    return verdict;
  },
);

/** The view-selecting parameters a locked page keeps across sign in. */
const RETURN_PARAMS = ["roster", "week", "view", "mode", "war", "username", "source"] as const;

/**
 * The part of the query string worth carrying through sign in, so a reader who
 * followed a link to one team or one week lands on it afterwards. An allow
 * list of short plain values: this ends up inside a link.
 */
async function lockedReturnQuery(
  query: Promise<Record<string, string | string[] | undefined>> | undefined,
): Promise<string> {
  if (!query) return "";
  const sp = await query;
  const kept = new URLSearchParams();
  for (const name of RETURN_PARAMS) {
    const value = sp[name];
    if (typeof value === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(value)) {
      kept.set(name, value);
    }
  }
  const text = kept.toString();
  return text ? `?${text}` : "";
}

/**
 * The first line of every league page body.
 *
 * Returns null when the reader may see the page, or the refusal to render in
 * its place. It has to run before the page reads anything: the budget only
 * protects the database if a refused request stops here. Why it lives in the
 * page body and nowhere earlier is in lib/league-view-gate.ts.
 *
 * A page that needs an account (lib/league-locked-pages.ts) passes itself as
 * `locked`. A signed-out reader of one gets the sign-in notice, and gets it
 * BEFORE the budget is asked: the notice does no league work, so it must not
 * spend the budget that the public pages share, or a crawl of locked pages
 * would shut real signed-out readers out of the overview.
 */
export async function refuseLeagueView(
  sleeperLeagueId: string,
  locked?: LockedLeaguePage,
  /** The page's own searchParams. Read only for the sign-in notice. */
  query?: Promise<Record<string, string | string[] | undefined>>,
): Promise<ReactElement | null> {
  // Not a Sleeper league id: the layout has already answered 404 for it.
  if (!/^\d{1,32}$/.test(sleeperLeagueId)) return null;
  if (locked && !(await leagueReaderId())) {
    const stored = await storedLeagueFacts(sleeperLeagueId);
    return (
      <LeagueSignInNotice
        sleeperLeagueId={sleeperLeagueId}
        leagueName={stored?.name ?? null}
        draftLeague={stored?.draftLeague}
        page={locked}
        returnQuery={await lockedReturnQuery(query)}
        shareImagePath={locked.shareImagePath?.(sleeperLeagueId) ?? null}
      />
    );
  }
  const verdict = await leagueViewVerdict(sleeperLeagueId);
  if (verdict.allowed) return null;
  return (
    <LeagueViewRefused reason={verdict.reason} sleeperLeagueId={sleeperLeagueId} />
  );
}

/**
 * What a reader sees when the league page budget refuses them. Same shell as
 * components/league-load-error.tsx, which is the other thing that can stand in
 * for a league.
 */
export function LeagueViewRefused({
  reason,
  sleeperLeagueId,
}: {
  reason: LeagueViewRefusalReason;
  sleeperLeagueId: string;
}) {
  const waitMinutes = Math.round(LEAGUE_VIEW_WINDOW_SECONDS / 60);
  const leaguePath = buildLeaguePath(sleeperLeagueId);
  const unavailable = reason === "unavailable";
  const member = reason === "member";
  // Set by an admin for one account (lib/account-tracking/suspension.ts).
  // Waiting does not lift it, so this version offers the contact page in
  // place of "try again".
  const suspended = reason === "suspended";

  const title = suspended
    ? "This account is suspended"
    : unavailable
      ? "League pages are not loading right now"
      : member
        ? "You have opened a lot of league pages"
        : "League pages are busy right now";
  const body = suspended
    ? "Your account tools, league pages and saved items are turned off. You can still read rankings, player pages, guides and the Beacon Brief. If you think this is a mistake, contact support."
    : unavailable
      ? "We could not reach our database, so this league cannot load yet. Wait a minute and try again."
      : member
        ? `Your account opened a lot of league pages in the last few minutes, so we paused new ones. Wait ${waitMinutes} minutes and try again.`
        : `A lot of league pages were requested in the last few minutes, so we paused new ones for readers who are not signed in. Wait ${waitMinutes} minutes and try again, or sign in to open your league now.`;
  const offerSignIn = !unavailable && !member && !suspended;

  const secondary = "ss-btn ss-btn-outline";

  return (
    <main id="main">
      <div className="ss-page ss-page-y flex min-h-[60vh] flex-col justify-center">
        <div role="alert" className="w-full">
          <p className="ss-kicker">League Pulse</p>
          <h1 className="ss-display mt-2 text-[clamp(40px,5.5vw,72px)] text-ink">{title}</h1>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted">{body}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {offerSignIn && (
              <Link
                href={`/login?next=${encodeURIComponent(leaguePath)}`}
                prefetch={false}
                className="ss-btn ss-btn-violet"
              >
                Sign in
              </Link>
            )}
            {suspended ? (
              <Link href="/contact" prefetch={false} className={secondary}>
                Contact support
              </Link>
            ) : (
              /* A plain anchor on purpose. A router link would be answered from
                 the client cache, and trying again has to be a real request. */
              <a href={leaguePath} className={secondary}>
                Try this league again
              </a>
            )}
            {!suspended && (
              <Link href="/tools/league-pulse" prefetch={false} className={secondary}>
                Back to League Pulse
              </Link>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
