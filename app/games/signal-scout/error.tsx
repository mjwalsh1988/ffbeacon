"use client";

import { startTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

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
  const router = useRouter();
  // reset() alone shows the same failed payload, so the page is asked for again.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  useEffect(() => {
    console.error("[signal-scout]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <main id="main">
      <div className="ss-page ss-page-y">
        <div
          role="alert"
          className="max-w-2xl py-12"
        >
          <p className="ss-kicker mb-2">
            Signal Scout
          </p>
          <h1 className="ss-display text-[clamp(44px,6vw,84px)] text-ink">
            We lost the signal
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-ink-muted">
            Something went wrong loading Signal Scout. Retry, or head back and
            try again in a moment.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={retry}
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
