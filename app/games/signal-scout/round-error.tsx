import { AlertTriangle, RefreshCw } from "lucide-react";

/**
 * A failed hint, guess or skip. With `onRefresh` it also offers to read the
 * round again, for a request that may have been saved without a reply. The
 * button sits outside the alert so only the sentence is spoken. An empty
 * `message` leaves the alert and the button in place while the round is read.
 */
export function RoundError({
  message,
  onRefresh,
  refreshing,
}: {
  message: string;
  onRefresh?: () => void;
  refreshing: boolean;
}) {
  return (
    <div className="mt-4">
      <div
        role="alert"
        className={
          message
            ? "flex items-start gap-2 border border-signal-danger px-4 py-3 text-sm text-signal-danger"
            : undefined
        }
      >
        {message && (
          <>
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{message}</span>
          </>
        )}
      </div>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          aria-disabled={refreshing}
          aria-busy={refreshing}
          className="ss-btn ss-btn-outline mt-3"
        >
          <RefreshCw aria-hidden="true" className="h-4 w-4 shrink-0" />
          {refreshing ? "Refreshing..." : "Refresh the round"}
        </button>
      )}
    </div>
  );
}
