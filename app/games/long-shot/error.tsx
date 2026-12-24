"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level error boundary for /games/long-shot. error.message is never
 * rendered (information disclosure); it goes to the console only. A started
 * attempt is saved server-side, so a retry resumes it.
 */
export default function LongShotError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[long-shot]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <main id="main">
      <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-20 sm:px-6 lg:px-8">
        <div role="alert" className="w-full py-12">
          <p className="ss-kicker mb-2">Long Shot</p>
          <h1 className="ss-display text-[clamp(32px,5vw,56px)] text-ink">The kick went wide</h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-ink-muted">
            Something went wrong loading Long Shot. Retry, or head back to the games. Your attempt is saved.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={reset}
              className="ss-btn ss-btn-violet"
            >
              Try again
            </button>
            <Link
              href="/games"
              className="ss-btn ss-btn-outline"
            >
              All games
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
