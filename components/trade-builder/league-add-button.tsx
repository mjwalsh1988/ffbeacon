import { Plus } from "lucide-react";

/**
 * Opens the drawer for one kind of asset. On a full side it stays focusable and
 * does nothing, and is described by the visible sentence that says why.
 */
export function LeagueAddButton({
  label,
  reasonId,
  onClick,
}: {
  label: string;
  /** The id of the sentence saying why, or null when the side has room. */
  reasonId: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        if (reasonId === null) onClick();
      }}
      aria-disabled={reasonId !== null || undefined}
      aria-describedby={reasonId ?? undefined}
      className="ss-btn ss-btn-outline ss-btn-sm gap-1.5"
    >
      <Plus aria-hidden="true" className="h-4 w-4" />
      {label}
    </button>
  );
}
