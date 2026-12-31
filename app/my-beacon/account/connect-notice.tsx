"use client";

import { useEffect, useRef } from "react";

/**
 * Why connecting a provider came back without one. The sentence is in the page
 * from the start, which screen readers do not announce, so it takes focus once.
 * The code is then taken off the address, so a later refresh drops the notice.
 * The email change notice uses it too, with its own query name.
 */
export function ConnectNotice({
  message,
  param = "connect_error",
  failed = true,
}: {
  message: string;
  param?: string;
  failed?: boolean;
}) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [param]);

  return (
    <p
      ref={ref}
      tabIndex={-1}
      className={`border-l-2 pl-3 font-semibold focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        failed ? "border-flare-ink text-signal-danger" : "border-line text-ink"
      }`}
    >
      {message}
    </p>
  );
}
