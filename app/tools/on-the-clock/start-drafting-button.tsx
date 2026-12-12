"use client";

import { ArrowDown } from "lucide-react";

/**
 * Mobile-only "Draft Help" shortcut. Smooth-scrolls down to the Sleeper
 * connect form. Respects prefers-reduced-motion by
 * falling back to an instant jump. Hidden from sm and up, where the form is
 * already close at hand.
 */
export function StartDraftingButton() {
  function scrollToForm() {
    const el = document.getElementById("otc-connect");
    if (!el) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
  }

  return (
    <button
      type="button"
      onClick={scrollToForm}
      className="ss-btn ss-btn-violet w-full sm:hidden"
    >
      Draft Help
      <ArrowDown aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}
