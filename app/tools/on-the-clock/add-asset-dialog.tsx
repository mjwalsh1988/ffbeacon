"use client";

/**
 * "Which side does this go on?"
 *
 * Opened by clicking a cell on the draft board while the trade builder is open.
 * It shows what that slot actually resolves to before anything is added, because
 * a slot is not an asset until you know who is in it: a made pick is the player
 * taken, and an unmade one is whoever the market would take there.
 *
 * The sides are labeled with real team names rather than A and B. In a draft
 * room "Side A" is meaningless until you remember which side you assigned
 * yourself to, and a three-way conversation about picks makes it worse.
 *
 * Focus: the dialog traps focus while open, Escape closes, and focus returns to
 * the board cell that opened it, so a keyboard user lands back where they were
 * instead of at the top of a 200-cell table.
 */

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { ResolvedAsset } from "@/lib/on-the-clock/trade-assets";

export function AddAssetDialog({
  open,
  asset,
  sideALabel,
  sideBLabel,
  onPick,
  onClose,
  adpKey = null,
}: {
  /** The ADP market the board used, which decides what it is called. */
  adpKey?: string | null;
  open: boolean;
  asset: ResolvedAsset | null;
  sideALabel: string;
  sideBLabel: string;
  onPick: (side: "a" | "b") => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const firstButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    // The side buttons are not rendered when the asset cannot be priced, so
    // focusing them would be a no-op and focus would stay on the board cell
    // BEHIND the overlay. The Tab handler below only wraps when focus is already
    // inside, so that would also leak the trap straight out into the page.
    const target = firstButtonRef.current ?? closeButtonRef.current ?? dialogRef.current;
    target?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open || !asset) return null;

  const unresolvable = asset.signalCheck === null;

  return (
    // A mouse convenience only: the keyboard closes this dialog with Escape
    // (the document listener above), so the backdrop needs no key handler.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ground/80 p-4"
      // Clicking the backdrop closes, matching the rest of the site's dialogs.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        // Focusable as a last resort, so the trap always has somewhere to land.
        tabIndex={-1}
        aria-labelledby="otc-add-asset-title"
        aria-describedby="otc-add-asset-desc"
        className="w-full max-w-md border border-line bg-ground p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="ss-kicker">Add to trade</p>
            <h2 id="otc-add-asset-title" className="ss-display mt-1 text-[32px] text-ink">
              {asset.label}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close without adding anything"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-line text-ink hover:bg-wash"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <p id="otc-add-asset-desc" className="mt-3 text-base text-ink-muted">
          {asset.detail}
        </p>

        {asset.simulated && (
          <p className="mt-3 border-t border-line pt-3 text-sm text-ink">
            This pick has not been made yet, so we are treating it as the player{" "}
            {adpKey === "rookie" ? "the FantasyPros rookie rankings put" : "Sleeper ADP says would go"}{" "}
            there. The report will say which assets were estimated this way.
          </p>
        )}

        {unresolvable ? (
          <p className="mt-4 border-t border-line pt-3 text-base text-ink-muted">
            We cannot price this slot. There is no FF Beacon value for the player behind it, so
            adding it would leave a hole in the totals rather than a number.
          </p>
        ) : (
          <>
            <p className="mt-4 text-base">
              <span className="text-ink-subtle">FF Beacon value: </span>
              <span className="ss-fig text-lg font-bold text-ink">
                {asset.value.toLocaleString()}
              </span>
            </p>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                ref={firstButtonRef}
                type="button"
                onClick={() => onPick("a")}
                className="ss-btn ss-btn-outline"
              >
                Add to {sideALabel}
              </button>
              <button
                type="button"
                onClick={() => onPick("b")}
                className="ss-btn ss-btn-outline"
              >
                Add to {sideBLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
