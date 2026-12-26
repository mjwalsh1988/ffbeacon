import { regularValuesSentence, usesRegularValues } from "@/lib/rankings/faq";

/** Under the board heading: says when a board has no values of its own. */
export function RegularValuesNote({
  sourceSlug,
  sourceLabel,
  formatSlug,
  leagueType,
}: {
  sourceSlug: string | null;
  sourceLabel: string;
  formatSlug: string;
  leagueType: string;
}) {
  if (!usesRegularValues(sourceSlug, formatSlug)) return null;
  return (
    <p className="mt-2 max-w-[70ch] text-base leading-relaxed text-ink-muted">
      {regularValuesSentence(sourceLabel, leagueType)}
    </p>
  );
}
