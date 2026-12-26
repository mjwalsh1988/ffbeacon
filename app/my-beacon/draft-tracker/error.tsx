"use client";

import { startTransition, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * The error page for every Draft Tracker route. A read of a saved draft that
 * fails throws (lib/draft-tracker/store.ts), and the reader needs to hear that
 * the draft was not lost.
 *
 * No <main> and no h1: app/my-beacon/layout.tsx supplies both. Try again asks
 * the server for the page again, the same way app/error.tsx does.
 *
 * Focus goes to the heading when the page appears, which is what announces it.
 * There is no role="alert", or the heading would be spoken twice.
 */
export default function DraftTrackerError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  useEffect(() => {
    headingRef.current?.focus();
    console.error("[draft tracker error boundary]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <div className="py-8">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="ss-display text-[34px] text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Draft Tracker could not be loaded
      </h2>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-muted">
        This is a loading problem. Your saved drafts and picks have not been deleted. Try again in
        a moment.
      </p>
      {error.digest && (
        <p className="ss-label mt-3 text-ink-subtle">
          Reference code: <span className="ss-fig text-ink-muted">{error.digest}</span>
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
  );
}
