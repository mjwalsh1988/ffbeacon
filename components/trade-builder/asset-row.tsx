import type { ReactNode } from "react";

export interface AssetRowNote {
  text: string;
  /** "danger" for something wrong with the row. Default "muted". */
  tone?: "muted" | "danger";
}

export interface AssetRowProps {
  /** The asset's name. A node, so a pick can bring its own tag. */
  label: ReactNode;
  /** A chip or tag before the name, such as the position. */
  leading?: ReactNode;
  /** One line under the name, such as position and team. */
  detail?: string | null;
  /** The formatted figure. Null or left out shows nothing; say a missing value
   * in words through `notes`. */
  value?: string | null;
  /** Extra lines under the detail, such as "No market value". */
  notes?: AssetRowNote[];
  /** The whole instruction, naming the asset and the side, so the buttons can
   * be told apart in a list. Starts with the visible word, "Remove". */
  removeLabel: string;
  onRemove: () => void;
  /** The side's heading id, so focus can find the next row after a removal. */
  removeGroup?: string;
}

/** One asset on one side of a trade. Renders a list item, for SideGroup. */
export function AssetRow({
  label,
  leading,
  detail,
  value,
  notes,
  removeLabel,
  onRemove,
  removeGroup,
}: AssetRowProps) {
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-line-soft py-2 last:border-b-0">
      {leading}
      {/* Long names wrap: cutting them short would hide them on a phone. */}
      <span className="min-w-0 flex-1 break-words">
        <span className="block text-[17px] font-bold text-ink">{label}</span>
        {detail && <span className="ss-fig block text-xs text-ink-muted">{detail}</span>}
        {notes?.map((note) => (
          <span
            key={note.text}
            className={`block text-xs ${
              note.tone === "danger" ? "text-signal-danger" : "text-ink-muted"
            }`}
          >
            {note.text}
          </span>
        ))}
      </span>
      {value != null && (
        <span className="ss-fig shrink-0 text-[17px] font-semibold text-ink">{value}</span>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        data-remove-group={removeGroup}
        className="ss-btn ss-btn-outline ss-btn-sm shrink-0"
      >
        Remove
      </button>
    </li>
  );
}
