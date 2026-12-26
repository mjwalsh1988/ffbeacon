"use client";

import { useEffect, useRef } from "react";

/**
 * Why connecting a provider came back without one. The sentence is in the page
 * from the start, which screen readers do not announce, so it takes focus once.
 * The code is then taken off the address, so a later refresh drops the notice.
 */
export function ConnectNotice({ message }: { message: string }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete("connect_error");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="border-l-2 border-flare-ink pl-3 font-semibold text-signal-danger focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {message}
    </p>
  );
}
