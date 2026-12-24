"use client";

import { useEffect, useRef } from "react";

/**
 * How many results a search found. Takes focus when it appears, because the
 * results replace part of a page the reader never left. Key it by the search, so
 * a new search is read and turning a page is not.
 */
export function SearchResultLine({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="mb-3 text-sm text-ink-muted focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {text}
    </p>
  );
}
