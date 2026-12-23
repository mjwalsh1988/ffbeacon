/** Whether a league's Sleeper status says its draft is behind it. */
export function draftIsFinished(status: unknown): boolean {
  return status === "in_season" || status === "post_season" || status === "complete";
}
