"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * A league page that failed to render. notFound() and redirect() pass straight
 * through error boundaries. Retry loads the page again, which reads the data
 * again, as components/league-load-error.tsx does.
 */
export default function LeagueError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("[league error boundary]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <main id="main">
      <div className="ss-page ss-page-y flex min-h-[60vh] flex-col justify-center">
        <div role="alert" className="w-full">
          <p className="ss-kicker">League Pulse</p>
          <h1 className="ss-display mt-2 text-[clamp(40px,6vw,72px)] text-ink">
            This league page hit an error
          </h1>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted">
            Something went wrong while loading this page. Try again, or head back to search.
          </p>
          {error.digest && (
            <p className="ss-label mt-3 text-ink-subtle">
              Reference code: <span className="ss-fig text-ink-muted">{error.digest}</span>
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ss-btn ss-btn-violet"
            >
              Retry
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
