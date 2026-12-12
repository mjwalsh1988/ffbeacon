"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Branded error state for the league deep view when the Sleeper sync fails.
 *
 * Shown instead of notFound() because pulseLeague returns the same failure for
 * a genuinely missing league and a transient Sleeper outage (getSleeperLeague
 * returns null in both cases), so a retry path is the friendlier default.
 *
 * Retry re-runs the current route's server render (router.refresh()), which
 * re-attempts the sync. Back returns to the League Pulse search page. Laid out
 * as a ruled Signal Sheet page; all colors come from theme tokens.
 */
export function LeagueLoadError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <main id="main">
      <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col justify-center px-4 py-20 sm:px-6 lg:px-8">
        <div role="alert" className="w-full border-t-6 border-line pt-4">
          <p className="ss-kicker">League Pulse</p>
          <h1 className="ss-display mt-3 text-[clamp(44px,6vw,84px)] text-ink">
            We couldn&apos;t load this league
          </h1>
          <p className="mt-5 max-w-md text-[17px] leading-normal text-ink-muted">
            Something went wrong while syncing from Sleeper. Try again, or head
            back to search.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => startTransition(() => router.refresh())}
              disabled={pending}
              aria-busy={pending}
              className="ss-btn ss-btn-violet disabled:cursor-wait"
            >
              {pending ? "Retrying..." : "Retry"}
            </button>
            <Link href="/tools/league-pulse" className="ss-btn ss-btn-outline">
              Back to League Pulse
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
