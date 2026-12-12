"use client";

/**
 * The edition switch: one real button whose name says what pressing it will
 * do. The result is announced by the live region in EditionProvider.
 *
 * The visible text and the accessible name are the same words, so a speech
 * user can say what they see.
 */

import { useEdition } from "./edition-provider";

export function EditionSwitch({ className = "" }: { className?: string }) {
  const { edition, toggle } = useEdition();
  const label =
    edition === "night" ? "Switch to day edition" : "Switch to night edition";
  return (
    <button type="button" onClick={toggle} className={className}>
      {label}
    </button>
  );
}
