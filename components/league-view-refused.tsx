import type { ReactElement } from "react";
import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { after } from "next/server";
import { LeagueSignInNotice } from "@/components/league-sign-in-notice";
import { leagueReaderId, storedLeagueName } from "@/lib/league-reader";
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
import { isLeagueAccessSuspended } from "@/lib/account-tracking/suspension";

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
    // An account an admin suspended gets the refusal page on every league
    // page, and is turned away before the budget is asked so it spends none.
    // The answer comes from a set held in memory, not a database read per
    // view, and a failure there lets the reader through
    // (lib/account-tracking/suspension.ts).
    if (userId && (await isLeagueAccessSuspended(userId, (task) => after(task)))) {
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
    return (
      <LeagueSignInNotice
        sleeperLeagueId={sleeperLeagueId}
        leagueName={await storedLeagueName(sleeperLeagueId)}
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
  const leaguePath = `/leagues/${sleeperLeagueId}`;
  const unavailable = reason === "unavailable";
  const member = reason === "member";
  // Set by an admin for one account (lib/account-tracking/suspension.ts).
  // Waiting does not lift it, so this version offers the contact page in
  // place of "try again".
  const suspended = reason === "suspended";

  const title = suspended
    ? "League pages are not available for this account"
    : unavailable
      ? "League pages are not loading right now"
      : member
        ? "You have opened a lot of league pages"
        : "League pages are busy right now";
  const body = suspended
    ? "League pages are turned off for this account. The rest of FF Beacon still works. If you think this is a mistake, contact support and we will look into it."
    : unavailable
      ? "We could not reach our database, so this league cannot load yet. Wait a minute and try again."
      : member
        ? `Your account opened a lot of league pages in the last few minutes, so we paused new ones. Wait ${waitMinutes} minutes and try again.`
        : `A lot of league pages were requested in the last few minutes, so we paused new ones for readers who are not signed in. Wait ${waitMinutes} minutes and try again, or sign in to open your league now.`;
  const offerSignIn = !unavailable && !member && !suspended;

  const secondary =
    "inline-flex min-h-11 items-center gap-1.5 rounded-card border border-ink-subtle bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-brand-cyan hover:text-brand-cyan focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan";

  return (
    <main id="main">
      <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-20 sm:px-6 lg:px-8">
        <div
          role="alert"
          className="w-full rounded-modal border border-line bg-surface-elevated px-8 py-10 text-center shadow-2xl shadow-black/40"
        >
          <p className="mb-2 text-sm font-medium uppercase tracking-wider text-brand-cyan">
            League Pulse
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {title}
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-ink-muted">{body}</p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {offerSignIn && (
              <Link
                href={`/login?next=${encodeURIComponent(leaguePath)}`}
                prefetch={false}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-card bg-beacon px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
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
            <Link href="/tools/league-pulse" prefetch={false} className={secondary}>
              Back to League Pulse
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
