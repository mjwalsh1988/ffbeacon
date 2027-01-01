/**
 * What stacked dialogs share (design spec 0.7).
 *
 * Owns which open dialog is on top, so one Escape closes one dialog, and the one
 * lock that keeps the page behind from scrolling. Used by SlideUpDialog,
 * ConfirmDialog and BottomSheet. Also owns the mark of a part that lies over the
 * page and is no dialog, which takes Escape before what it covers. Browser only.
 */

/**
 * Whether the dialog with this aria-modal shell should take a key press. The
 * dialog that holds focus is the top one. When focus is in no dialog (a press on
 * plain text drops it to the page body), the last one in the page is: dialogs are
 * added to the end of the page as they open.
 */
export function isTopDialog(shell: Node | null): boolean {
  for (let node: Node | null = document.activeElement; node; node = node.parentNode) {
    if ((node as Element).getAttribute?.("aria-modal") === "true") return node === shell;
  }
  const open = document.querySelectorAll('[aria-modal="true"]');
  return open.length === 0 || open[open.length - 1] === shell;
}

/** Spread on a part that lies over the page for a moment and closes itself on Escape. */
export const OVER_PAGE = { "data-over-page": "" } as const;

/** Whether such a part is showing. What it covers then leaves Escape to it. */
export function isPageCovered(): boolean {
  return document.body.querySelector("[data-over-page]") !== null;
}

let locks = 0;
let overflowBefore = "";

/**
 * Stops the page behind from scrolling. Returns the way to release it. Locks are
 * counted: the first keeps the page's own value and the last release puts it
 * back, in whatever order the dialogs close.
 */
export function lockPageScroll(): () => void {
  if (locks === 0) {
    overflowBefore = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  locks += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    locks -= 1;
    if (locks === 0) document.body.style.overflow = overflowBefore;
  };
}
