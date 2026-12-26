/**
 * A server action whose answer never arrives (a lost connection, a timeout)
 * rejects, and inside a transition a rejection replaces the whole form with the
 * error page. This turns it into an ordinary refused result, so the form stays
 * as it is and shows its own error line.
 */

import { unstable_rethrow } from "next/navigation";

export const OUTCOME_UNKNOWN =
  "The answer did not arrive, so the change may or may not have been made. Reload the page to check before you try again.";

const refused = (error: string) => ({ ok: false as const, error });

/*
 * The refused results for an action that answers `{ ok, error }`. A form with
 * typed text never says to reload, which would delete it.
 */

/** A list or a button with nothing typed. */
export const LOST = refused(OUTCOME_UNKNOWN);

/** Something that may be irreversible, on a page that can hold typed text. */
export const LOST_CHECK = refused(
  "The answer did not arrive, so the change may or may not have been made. Check in a new tab before you try again.",
);

/** The same, where the typed text belongs to the form being acted on. */
export const LOST_ACTION = refused(
  "The answer did not arrive, so the change may or may not have been made. What you typed is still here. Check in a new tab before you try again.",
);

/** A file change in the order editor, where a reload would drop an open section. */
export const LOST_ORDER_FILE = refused(
  "The answer did not arrive, so the change may or may not have been made. Save any open section, then reload the page to check.",
);

/** Typed text, and saving it twice does no harm. */
export const LOST_SAVE = refused(
  "The answer did not arrive, so this may or may not be saved. What you typed is still here. Check your connection and save again.",
);

/** Typed text, and a second save could make a second row. */
export const LOST_CREATE = refused(
  "The answer did not arrive, so this may or may not be saved. What you typed is still here. Check in a new tab before you save again.",
);

export const LOST_PASSWORD = refused(
  "The answer did not arrive, so your password may or may not have changed. Try again. If your current password is refused, the new one is already in place.",
);

export const LOST_EMAIL = refused(
  "The answer did not arrive. Look for a confirmation email before you try again.",
);

/** What `work` answers, or `lost` when no answer came. */
export async function answerOr<T, L>(work: () => Promise<T>, lost: L): Promise<T | L> {
  try {
    return await work();
  } catch (err) {
    // A redirect or a not found from the server is Next's to handle.
    unstable_rethrow(err);
    console.error("[lost connection] no answer", err);
    return lost;
  }
}
