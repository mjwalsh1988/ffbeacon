"use client";

import { useEffect } from "react";
import "./globals.css";

/**
 * Last-resort error boundary, for a failure in the root layout itself.
 *
 * app/error.tsx sits inside the root layout, so it cannot catch an error thrown
 * by the layout (the site header runs a Supabase auth call and three queries on
 * every render, all of which can fail). When that happens this replaces the
 * whole document, which is why it has to render its own <html> and <body>.
 *
 * Kept deliberately plain: the header, footer, fonts, and every other layout
 * component are exactly what is presumed broken here, so nothing from the layout
 * is imported. globals.css is imported directly so the theme tokens still apply
 * and no color is hardcoded. The html element carries data-edition="night" so
 * the night tokens are set without the layout. The layout's font variables are
 * absent here, so type falls back to the system and Arial Narrow stacks. The reload is a full document load rather than reset(),
 * because a root layout that failed once will usually fail again on a re-render
 * of the same tree.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global error boundary]", error);
    // A caught error never reaches window; this is what reports it.
    if (typeof reportError === "function") reportError(error);
  }, [error]);

  return (
    <html lang="en" data-edition="night" className="dark">
      <body className="font-sans antialiased">
        <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-4 py-20 sm:px-6">
          <div role="alert" className="w-full">
            <p className="ss-kicker">FF Beacon</p>
            <h1 className="ss-display mt-3 text-[clamp(44px,6vw,84px)] text-ink">
              The site hit an error
            </h1>
            <p className="mt-4 max-w-md text-[17px] leading-normal text-ink-muted">
              Something failed before the page could render. Reloading usually
              clears it.
            </p>
            {error.digest && (
              <p className="ss-label mt-3 text-ink-subtle">
                Reference code:{" "}
                <span className="ss-fig text-ink-muted">{error.digest}</span>
              </p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => reset()} className="ss-btn">
                Try again
              </button>
              {/* A plain anchor on purpose: this screen replaces the root
                  layout after a crash, so a full page load is the recovery,
                  not a client-side navigation through the broken tree. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="ss-btn ss-btn-outline">
                Reload the home page
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
