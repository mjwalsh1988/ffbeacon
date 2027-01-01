export interface SaveOutcome {
  ok: boolean;
  text: string;
}

/**
 * The visible result beside a Save button. Not a live region: the page's one
 * announcer speaks it.
 */
export function SaveResult({ outcome }: { outcome: SaveOutcome | null }) {
  if (!outcome) return null;
  return <p className={`text-sm font-bold ${outcome.ok ? "text-ink" : "text-flare-ink"}`}>{outcome.text}</p>;
}
