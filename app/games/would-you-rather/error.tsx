"use client";

import { startTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * Route-level error boundary for /games/would-you-rather.
 *
 * Covers a render-time failure the client's own state machine cannot: its
 * failure strip only handles a fetch that came back wrong AFTER the page had
 * rendered. Same ruled retry block as the Signal Scout boundary and
 * components/league-load-error.tsx.
 *
 * `error.message` is deliberately never rendered. It can carry internal detail,
 * and a reader can do nothing with it; it goes to the console for diagnosis.
 */
export default function WouldYouRatherError({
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
    console.error("[would-you-rather]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <main id="main">
      <div className="ss-page ss-page-y max-w-2xl">
        <div
          role="alert"
          className="w-full"
        >
          <p className="ss-kicker mb-2">
            Would You Rather
          </p>
          <h1 className="ss-display text-[clamp(44px,6vw,84px)] text-ink">
            That trade would not load
          </h1>
          <p className="mt-4 max-w-xl text-base text-ink-muted">
            Nothing was recorded, so retrying costs you nothing. If it keeps
            happening, the other games are unaffected.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={retry}
              className="ss-btn ss-btn-violet"
            >
              Retry
            </button>
            <Link
              href="/games"
              className="ss-btn ss-btn-outline"
            >
              Back to games
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
