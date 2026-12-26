/**
 * What a failed send says about whether the message reached the channel.
 *
 * Written by ./post.ts into league_relay_posts.error and read by the admin
 * page, so the two agree on which failures must not be retried blindly.
 */

/** Discord never answered, so it may or may not have the message. */
export function noAnswerReason(detail: string): string {
  return `No answer from Discord, so the message may have arrived (${detail}).`;
}

/** A send that started and was never recorded (see releaseStaleClaims). */
export const UNCONFIRMED_SEND =
  "The send started and never confirmed, so the message may have arrived. Not retried automatically.";

/** Whether this failed row's message may already be in the channel. */
export function mayHaveArrived(error: string | null): boolean {
  if (!error) return false;
  return /may have arrived|never confirmed|Discord post 5\d\d/.test(error);
}

/** What a move covered by a digest says. Allow retry deletes these rows too. */
export function coveredByDigestNote(digestKey: string): string {
  return `Covered by the run digest (${digestKey}).`;
}
