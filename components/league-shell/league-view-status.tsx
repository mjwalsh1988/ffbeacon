import { Loader2 } from "lucide-react";

/**
 * The working line for a control that loads the page again. Always in the DOM,
 * so the sentence is announced when it arrives, and visible only while there
 * is one.
 */
export function LeagueViewStatus({ sentence }: { sentence: string | null }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={sentence ? "flex items-center gap-2 pb-2 text-sm text-ink-muted" : "sr-only"}
    >
      {sentence && (
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
      )}
      {sentence}
    </p>
  );
}
