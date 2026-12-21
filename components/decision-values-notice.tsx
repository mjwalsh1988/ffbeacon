/**
 * The small note on a tool that returns a decision (Signal Check, the trade
 * calculator, Trade Ideas, On The Clock, Blueprint, the FAAB calculator and
 * the league Waivers page).
 *
 * Owner rule, 2026-12-21: those tools always price on FF Beacon values,
 * whatever source the reader chose in the site header, because a grade needs
 * every asset on one scale and most other sources publish no draft pick values
 * and few redraft boards. A reader who chose another source is told so here.
 * A reader already on FF Beacon values sees nothing: there is nothing to
 * explain.
 *
 * Both names are display names from source_registry, resolved by the caller
 * (describeSource in lib/source.ts). Pass `readerSourceName` as null when the
 * reader's source is the decision source.
 */
export function DecisionValuesNotice({
  decisionSourceName,
  readerSourceName,
  className,
}: {
  decisionSourceName: string;
  readerSourceName: string | null;
  className?: string;
}) {
  if (!readerSourceName) return null;
  return (
    <div
      role="note"
      className={`border-l-2 border-accent py-1 pl-3 ${className ?? ""}`}
      data-testid="decision-values-notice"
    >
      <p className="ss-kicker">Graded on {decisionSourceName} values</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        Your selected source, {readerSourceName}, is not used here. Tools that
        grade a decision need every player and pick on one scale, and most
        other sources do not publish draft pick values or every redraft board.
      </p>
    </div>
  );
}
