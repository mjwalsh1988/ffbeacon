"use client";

import { startTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * Site-wide error boundary.
 *
 * Before this existed, the only error boundary on the site was
 * app/games/signal-scout/error.tsx, so a render error anywhere else had nothing
 * to catch it. On a first page load that is survivable (the server answers with
 * an error page), but the App Router navigates in place: a link click swaps the
 * page contents without a document load. An uncaught error during one of those
 * navigations tears the tree down with no replacement, and the reader is left on
 * a page where nothing responds until they refresh by hand. That is the "it
 * eventually stops working" half of the reported bug.
 *
 * This boundary does NOT change 404 behavior. Next re-throws the sentinel
 * errors that notFound() and redirect() raise straight past error boundaries, so
 * a missing player still answers a real 404. That matters because it is the same
 * concern that keeps a loading.tsx out of the app root (see
 * app/leagues/loading.tsx for the full write-up), and it is worth being explicit
 * that the two cases differ.
 *
 * reset() alone only clears the error on screen, so a failed server render is
 * shown again from the same payload. Try again asks the server for the page
 * again with router.refresh() and resets in the same transition, without a full
 * document reload. The home link is the escape hatch when it fails again.
 *
 * Laid out as a Signal Sheet page: a 6 px rule, a display headline and ss-btn
 * actions. All colors come from theme tokens; no hex is hardcoded.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  useEffect(() => {
    console.error("[app error boundary]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <main id="main">
      <div className="ss-page ss-page-y">
        <div role="alert" className="w-full max-w-2xl py-12">
          <h1 className="ss-display text-[clamp(44px,6vw,84px)] text-ink">
            Something went wrong
          </h1>
          <p className="mt-4 max-w-md text-[17px] leading-normal text-ink-muted">
            This page hit an error while loading. Trying again usually clears it.
          </p>
          {error.digest && (
            <p className="ss-label mt-3 text-ink-subtle">
              Reference code:{" "}
              <span className="ss-fig text-ink-muted">{error.digest}</span>
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" onClick={retry} className="ss-btn">
              Try again
            </button>
            <Link href="/" className="ss-btn ss-btn-outline">
              Go to the home page
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
