"use client";

import { useEffect, useRef, useState } from "react";

export function MemberCopyCode({ code }: { code: string }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = async () => {
    if (timer.current) clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Code copied.");
    } catch {
      // Left on screen: it tells the reader what to do next.
      setMessage("Clipboard unavailable. Select the code and copy it.");
      return;
    }
    timer.current = setTimeout(() => setMessage(""), 2500);
  };
  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy code ${code}`}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        Copy code
      </button>
      <span role="status" className="text-sm text-ink">
        {message}
      </span>
    </>
  );
}
