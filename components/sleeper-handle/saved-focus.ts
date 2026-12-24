/**
 * Carries focus from a save form to the identity card that replaces it.
 *
 * Saving refreshes the page, and on a tool page the form is unmounted and the
 * card is mounted in the same update. Without a hand-off, focus falls to the
 * page body. The form leaves a mark as it goes, but only when focus was still
 * inside it, and the card that mounts right after takes focus to its heading.
 */

/** Long enough for one update, short enough never to reach another page. */
const MARK_MS = 1_000;

let markedAt = 0;

export function markFocusForCard(): void {
  markedAt = Date.now();
}

/** True once per mark, and only right after it was left. */
export function takeFocusForCard(): boolean {
  const fresh = Date.now() - markedAt < MARK_MS;
  markedAt = 0;
  return fresh;
}
