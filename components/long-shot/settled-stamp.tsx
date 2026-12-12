/**
 * The Yesterday card's stamp (plan 18A.11): a rotated mono pill reading
 * "Settled" or "Not settled yet". Static, so reduced motion changes nothing.
 */

export function SettledStamp({ settled }: { settled: boolean }) {
  return (
    <span className="ss-tag ss-tag-lamp">
      {settled ? "Settled" : "Not settled yet"}
    </span>
  );
}
