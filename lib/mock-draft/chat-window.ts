/**
 * When the chat of a finished draft closes. Pure and safe in the browser.
 *
 * The database decides whether a message is taken (mock_draft_int_chat_closes_at).
 * This is the same sum for the words on screen and for refusing early.
 */

/** In epoch ms. Null while the draft is not finished. */
export function chatClosesAt(completedAt: string | null, minutes: number): number | null {
  return completedAt === null ? null : Date.parse(completedAt) + minutes * 60_000;
}
