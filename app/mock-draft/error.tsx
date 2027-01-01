"use client";

import { useEffect, useRef } from "react";
import SiteError from "@/app/error";

/**
 * The site's error page, drawn inside the mock draft layout so that the loading page
 * survives a failed room page. Its heading takes focus, which would otherwise fall
 * to the body during the move from the form.
 */
export default function MockDraftError(props: { error: Error & { digest?: string }; reset: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const heading = box.current?.querySelector<HTMLElement>("h1");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
  }, []);
  return (
    <div ref={box} className="contents">
      <SiteError {...props} />
    </div>
  );
}
