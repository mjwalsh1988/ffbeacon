import { Suspense } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  loadSavedSleeperHandle,
  signedInUserId,
} from "@/lib/sleeper-handle/resolve";
import {
  loadMemberLeagues,
  type MemberLeagues,
} from "@/lib/cockpit/member-leagues";
import { NO_LEAGUE_LINKS, cockpitGreeting } from "@/lib/cockpit/member-home";
import { PageBody } from "@/components/app-shell/page-body";
import { loadSleeperSaveLimit } from "@/lib/sleeper-handle/limit";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { CockpitLeagueArea } from "@/components/cockpit/cockpit-league-area";
import { CockpitLeagueCount } from "@/components/cockpit/cockpit-league-count";
import { CockpitLeagues } from "@/components/cockpit/cockpit-leagues";
import { AccountUnreadNote } from "@/components/sleeper-handle/account-unread-note";
import { CockpitSaveHandle } from "@/components/cockpit/cockpit-save-handle";
import { PlusCockpitLine } from "@/components/membership/plus-cockpit-line";
import { MockDraftBar } from "@/components/mock-draft/mock-draft-bar";

/**
 * The member home on "/" (CK-T132): what a signed-in member gets in place of
 * the marketing sections when the cockpit.memberHome switch is on. The page
 * (app/page.tsx) decides who gets it; this never checks that again.
 *
 * THE SHELL NEVER WAITS ON SLEEPER
 *   Two small reads are awaited here, both of the reader's own stored row and
 *   neither able to reach Sleeper: the first name for the h1, and the saved
 *   handle with the reader's id (the same memoized read the page's sign-in
 *   check already made, because the page hands its client down).
 *   Everything that can make a Sleeper request is inside Suspense.
 *
 * ONE SLEEPER REQUEST, AT MOST
 *   The league loader is started ONCE here, not awaited, and the one promise is
 *   handed to both the count line and the league list. A member with nothing
 *   saved never starts it, so that home makes no Sleeper request at all.
 *
 * Headings: the masthead is the page's one h1. Each block under it is an h2
 * (the league table brings its own, visually hidden).
 */
export async function CockpitHome({
  supabase,
}: {
  /**
   * The client the page asked the session with. Passing the same one down is
   * what makes the reads of the reader's identity below reuse the page's
   * memoized answer: no second auth.getUser() for this page.
   */
  supabase: SupabaseClient<Database>;
}) {
  let accountUnread = false;
  const [firstName, saved, userId] = await Promise.all([
    loadFirstName(supabase),
    loadSavedSleeperHandle(supabase, { onReadFailed: () => void (accountUnread = true) }),
    signedInUserId(supabase),
  ]);

  // Started, not awaited. Null when nothing is saved: no loader, no request.
  // The id is the session's own, from the memoized auth.getUser(), never a
  // value from the request. With no id the session is gone, and the league
  // area says so.
  const data: Promise<MemberLeagues | null> | null = saved
    ? userId
      ? loadMemberLeagues(supabase, userId)
      : Promise.resolve(null)
    : null;
  // Only for the words around the save form, so only when it is shown.
  const limit = !saved && !accountUnread && userId ? await loadSleeperSaveLimit(userId) : null;
  // The two readers below each handle a failed load themselves. This only
  // keeps a load that fails before either has attached from being reported as
  // unhandled; it does not swallow the failure for them.
  data?.catch(() => {});

  return (
    <PageBody>
      <PageMasthead
        eyebrow="My Signal"
        title={cockpitGreeting(firstName)}
        description={
          data ? (
            <Suspense fallback={null}>
              <CockpitLeagueCount data={data} />
            </Suspense>
          ) : undefined
        }
      />

      <div className="mt-8">
        {/* Stays mounted across the refresh after a saved username, so focus
            can follow the reader from the form to the list that replaces it. */}
        <CockpitLeagueArea>
          {data ? (
            <Suspense
              fallback={
                // Words a reader can see, with the list's height held so the
                // page does not jump when the leagues arrive.
                <div className="min-h-[320px] border-y border-line py-5">
                  <p className="text-base text-ink-muted">
                    Loading your leagues
                  </p>
                </div>
              }
            >
              <CockpitLeagues data={data} />
            </Suspense>
          ) : accountUnread ? (
            <AccountUnreadNote className="border-y border-line py-5" />
          ) : (
            <CockpitSaveHandle limit={limit} />
          )}
        </CockpitLeagueArea>
      </div>

      <section
        aria-labelledby="cockpit-no-league-heading"
        className="mt-12 border-t border-line pt-6"
      >
        <h2
          id="cockpit-no-league-heading"
          className="ss-display text-[28px] sm:text-[32px]"
        >
          No league needed
        </h2>
        <ul role="list" className="mt-4 flex flex-wrap gap-3">
          {NO_LEAGUE_LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="ss-btn ss-btn-outline">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <MockDraftBar placement="my-signal" className="mt-12" />

      {data && (
        <Suspense fallback={null}>
          <PlusCockpitLine data={data} />
        </Suspense>
      )}
    </PageBody>
  );
}

/**
 * The reader's first name, from their own preferences row. Row level security
 * returns only the signed-in reader's row, so no id is passed. Never throws: a
 * failed read is a greeting with no name.
 */
async function loadFirstName(
  supabase: SupabaseClient<Database>,
): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("user_preferences")
      .select("first_name")
      .maybeSingle();
    if (error) return null;
    return data?.first_name ?? null;
  } catch {
    return null;
  }
}
