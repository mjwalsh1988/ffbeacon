import type { ReactNode } from "react";
import { Check, Plus } from "lucide-react";

/**
 * One row of the drawer: the asset, and one button that puts it in or takes it
 * back out. The button's name is the whole instruction, so thirty of them can be
 * told apart in a list, and its change from Add to Remove is the state (which is
 * why it is not aria-pressed). The cap never blocks Remove.
 */
export function LeaguePickerRow({
  added,
  atCap,
  name,
  sideWords,
  onToggle,
  children,
}: {
  added: boolean;
  atCap: boolean;
  /** Plain name of the asset, for the button's accessible name. */
  name: string;
  /** "receive" or "send". */
  sideWords: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  const disabled = atCap && !added;
  return (
    <div className="flex items-center gap-3 border-b border-line-soft py-3">
      <span className="min-w-0 flex-1 break-words">{children}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onToggle}
        aria-label={
          added
            ? `Remove ${name} from what you ${sideWords}`
            : disabled
              ? `Add ${name} to what you ${sideWords}. That side is full, so remove something first.`
              : `Add ${name} to what you ${sideWords}`
        }
        className={`ss-btn ss-btn-sm shrink-0 gap-1 ${added ? "ss-btn-outline" : ""}`}
      >
        {added ? (
          <Check aria-hidden="true" className="h-4 w-4" />
        ) : (
          <Plus aria-hidden="true" className="h-4 w-4" />
        )}
        <span aria-hidden="true">{added ? "Remove" : "Add"}</span>
      </button>
    </div>
  );
}
