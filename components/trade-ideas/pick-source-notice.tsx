/**
 * Says, once per result, that pick values are not from the reader's own source
 * (lib/pick-pricing.ts). Renders nothing when they are.
 */
export function PickSourceNotice({
  pickSourceDisplay,
  sourceDisplay,
  partial = false,
}: {
  /** The source that priced the picks in place of the reader's, else null. */
  pickSourceDisplay: string | null | undefined;
  sourceDisplay: string | null | undefined;
  /** The reader's source prices some picks, just not every one in view. */
  partial?: boolean;
}) {
  if (!pickSourceDisplay || !sourceDisplay) return null;
  return (
    <p className="border-l-2 border-line pl-3 text-xs leading-relaxed text-ink-muted">
      {partial
        ? `Some draft pick values are from ${pickSourceDisplay}. ${sourceDisplay} does not price every pick.`
        : `Draft pick values are from ${pickSourceDisplay}. ${sourceDisplay} does not price picks.`}
    </p>
  );
}
