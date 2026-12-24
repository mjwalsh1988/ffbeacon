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
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Code copied.");
    } catch {
      setMessage("Clipboard unavailable. Select the code and copy it.");
    }
    if (timer.current) clearTimeout(timer.current);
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
      <span role="status" className="sr-only">
        {message}
      </span>
    </>
  );
}
