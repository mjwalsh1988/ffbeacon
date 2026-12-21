import { Suspense } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import {
  loadMemberLeagues,
  type MemberLeagues,
} from "@/lib/cockpit/member-leagues";
import { NO_LEAGUE_LINKS, cockpitGreeting } from "@/lib/cockpit/member-home";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { CockpitLeagueCount } from "@/components/cockpit/cockpit-league-count";
import { CockpitLeagues } from "@/components/cockpit/cockpit-leagues";
import { CockpitSaveHandle } from "@/components/cockpit/cockpit-save-handle";

/**
 * The member home on "/" (CK-T132): what a signed-in member gets in place of
 * the marketing sections when the cockpit.memberHome switch is on. The page
 * (app/page.tsx) decides who gets it; this never checks that again.
 *
 * THE SHELL NEVER WAITS ON SLEEPER
 *   Two small reads are awaited here, both of the reader's own stored row and
 *   neither able to reach Sleeper: the first name for the h1, and the saved
 *   handle (the same memoized read the page's sign-in check already made).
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
export async function CockpitHome() {
  const supabase = await createClient();
  const [firstName, saved] = await Promise.all([
    loadFirstName(supabase),
    loadSavedSleeperHandle(supabase),
  ]);

  // Started, not awaited. Null when nothing is saved: no loader, no request.
  const data = saved ? startMemberLeagues(supabase) : null;
  // The two readers below each handle a failed load themselves. This only
  // keeps a load that fails before either has attached from being reported as
  // unhandled; it does not swallow the failure for them.
  data?.catch(() => {});

  return (
    <PageBody>
      <PageMasthead
        eyebrow="My cockpit"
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
        {data ? (
          <Suspense
            fallback={
              <div
                aria-busy="true"
                className="min-h-[320px] border-y border-line py-5"
              >
                <p className="sr-only">Loading your leagues</p>
              </div>
            }
          >
            <CockpitLeagues data={data} />
          </Suspense>
        ) : (
          <CockpitSaveHandle />
        )}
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

/**
 * Starts the one league load. The id handed to the loader is the session's
 * own, from supabase.auth.getUser(), never a value from the request. Null when
 * the session is gone by the time this runs.
 */
async function startMemberLeagues(
  supabase: SupabaseClient<Database>,
): Promise<MemberLeagues | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return loadMemberLeagues(supabase, user.id);
}
