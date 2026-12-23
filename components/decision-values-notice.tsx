/**
 * The small note under a tool that grades a trade or a move (Signal Check, the
 * trade calculator, Trade Ideas, On The Clock, Blueprint, FAAB and waivers).
 *
 * Owner rule, 2026-12-22: everything that grades a trade or a move is computed
 * on FF Beacon values, whatever source the reader chose, because the other
 * sources do not value everything that can be traded. A reader on another
 * source is told so here, under the result. A reader already on FF Beacon
 * sees nothing: there is nothing to explain.
 *
 * Both names are display names from source_registry, resolved by the caller
 * (describeSource in lib/source.ts). Pass `readerSourceName` as null when the
 * reader's source is the decision source.
 */

/** The notice in words, so a live region can say it with the grade. */
export function decisionValuesSentence(
  decisionSourceName: string,
  readerSourceName: string | null | undefined,
): string {
  if (!readerSourceName) return "";
  return `This result uses ${decisionSourceName} values, not ${readerSourceName}. ${readerSourceName} does not put a value on everything that can be traded, so we grade every trade and move on ${decisionSourceName} values.`;
}

export function DecisionValuesNotice({
  decisionSourceName,
  readerSourceName,
  className,
}: {
  decisionSourceName: string;
  readerSourceName: string | null | undefined;
  className?: string;
}) {
  if (!readerSourceName) return null;
  return (
    <p
      role="note"
      className={`border-l-2 border-accent pl-3 text-sm leading-relaxed text-ink-muted ${className ?? ""}`}
      data-testid="decision-values-notice"
    >
      {decisionValuesSentence(decisionSourceName, readerSourceName)}
    </p>
  );
}
