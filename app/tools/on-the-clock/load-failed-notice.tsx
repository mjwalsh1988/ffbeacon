"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Shown where the draft room would be when the settings could not be read. Try
 * again asks the server for this page again, so focus stays on the button while
 * it fails. When it works the notice goes away and focus moves to the page
 * heading.
 */
export function LoadFailedNotice() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tried, setTried] = useState(false);
  const triedRef = useRef(false);

  useEffect(
    () => () => {
      if (!triedRef.current) return;
      const heading = document.querySelector<HTMLElement>("#otc-connect h1");
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus();
    },
    [],
  );

  const retry = () => {
    if (pending) return;
    triedRef.current = true;
    setTried(true);
    startTransition(() => router.refresh());
  };

  return (
    <div className="max-w-2xl py-12">
      <h2 className="ss-display text-[clamp(32px,4vw,44px)] text-ink">
        We could not load On The Clock.
      </h2>
      <p className="mt-4 text-base leading-relaxed text-ink-muted">
        This is a problem on our side.
      </p>
      <button
        type="button"
        onClick={retry}
        aria-disabled={pending}
        className="ss-btn ss-btn-violet mt-6 min-h-11"
      >
        Try again
      </button>
      <p role="status" className="mt-3 text-sm text-ink">
        {pending
          ? "Trying again."
          : tried
            ? "On The Clock still did not load. Try again in a moment."
            : ""}
      </p>
    </div>
  );
}
