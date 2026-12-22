import { Plus } from "lucide-react";

/** Opens the drawer for one kind of asset. `reason` says why it is disabled. */
export function LeagueAddButton({
  label,
  reason,
  onClick,
}: {
  label: string;
  /** Null when the side has room. */
  reason: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={reason !== null}
      onClick={onClick}
      aria-label={reason ? `${label}. ${reason}` : undefined}
      className="ss-btn ss-btn-outline ss-btn-sm gap-1.5"
    >
      <Plus aria-hidden="true" className="h-4 w-4" />
      {label}
    </button>
  );
}
