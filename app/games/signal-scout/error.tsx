"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level error boundary for /games/signal-scout. Catches render-time
 * failures the client state machine's own per-operation error strips
 * (startError/hintError/guessError in signal-scout-client.tsx) can't cover,
 * since those only handle failed fetches after the page has already
 * rendered. Mirrors the branded retry-card pattern from
 * components/league-load-error.tsx (role="alert" centered card, min-h-11
 * targets, ss-btn-violet primary action), Signal Scout branded.
 *
 * Next.js requires this file to be a Client Component exporting a default
 * function that receives { error, reset }. error.message is deliberately
 * never rendered (information disclosure); it only goes to console.error
 * for diagnosis.
 */
export default function SignalScoutError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[signal-scout]", error);
  }, [error]);

  return (
    <main id="main">
      <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-20 sm:px-6 lg:px-8">
        <div
          role="alert"
          className="w-full border-t-[6px] border-line pt-10 text-center"
        >
          <p className="ss-kicker mb-2">
            Signal Scout
          </p>
          <h1 className="ss-display text-[clamp(44px,6vw,84px)] text-ink">
            We lost the signal
          </h1>
          <p className="mx-auto mt-3 max-w-md text-base text-ink-muted">
            Something went wrong loading Signal Scout. Retry, or head back and
            try again in a moment.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="ss-btn ss-btn-violet"
            >
              Retry
            </button>
            <Link
              href="/"
              className="ss-btn ss-btn-outline"
            >
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
