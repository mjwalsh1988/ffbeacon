/**
 * Whether there is a turn right now, and how the room says it.
 *
 * The pick count alone names a seat before the draft starts, while it is paused
 * and in an auction, where there is no turn order. Only the status and the
 * draft type tell those apart.
 */

export type TurnPhase = "live" | "not-started" | "paused" | "auction";

export function turnPhase(draft: {
  draftStatus: string | null;
  draftType: string | null;
  pickCount: number;
}): TurnPhase {
  if ((draft.draftType ?? "").toLowerCase() === "auction") return "auction";
  if (draft.draftStatus === "paused") return "paused";
  if (draft.draftStatus === "pre_draft" && draft.pickCount === 0) return "not-started";
  return "live";
}

/** The banner and spoken sentence for every phase but a live turn order. */
export function waitingSentence(
  phase: Exclude<TurnPhase, "live">,
  opts: { mine: boolean; team: string; pickLabel: string },
): string {
  if (phase === "auction") {
    return "This is an auction draft, so there is no pick order.";
  }
  if (phase === "paused") {
    return opts.mine
      ? "The draft is paused. It is your pick when it resumes."
      : `The draft is paused. Next up is ${opts.team}, ${opts.pickLabel}.`;
  }
  return opts.mine
    ? "The draft has not started. You have the first pick."
    : `The draft has not started. First pick: ${opts.team}.`;
}
