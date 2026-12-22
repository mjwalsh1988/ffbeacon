/**
 * The button that loads what a select is set to. A select alone must not load:
 * on Windows the arrow keys on a closed select change it on every press
 * (WCAG 3.2.2). It submits the form around it, so Enter on the select works
 * too.
 *
 * aria-disabled rather than disabled, so focus can come back to it after the
 * load. The form's submit handler ignores it while inactive.
 */
export function LeagueViewSubmit({
  id,
  label,
  busy,
  reason,
}: {
  id: string;
  label: string;
  /** A change is loading. */
  busy: boolean;
  /** Why there is nothing to load, or null when there is. */
  reason: string | null;
}) {
  const reasonId = `${id}-reason`;
  return (
    <>
      <button
        id={id}
        type="submit"
        aria-disabled={busy || reason !== null || undefined}
        aria-describedby={reason ? reasonId : undefined}
        className="ss-seg shrink-0 aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:text-ink-subtle"
      >
        {label}
      </button>
      {/* Hidden: heard as the button's description and nowhere else. */}
      {reason && (
        <span id={reasonId} hidden>
          {reason}
        </span>
      )}
    </>
  );
}
