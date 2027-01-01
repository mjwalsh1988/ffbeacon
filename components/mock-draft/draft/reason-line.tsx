/**
 * Why a Draft button can or cannot be used (design spec 6.1), and the refusal
 * line of 5.4. The turn a list is drawn for is defined here.
 */

export type DraftTurn =
  | { kind: "mine" }
  /** Someone else is on the clock. */
  | { kind: "waiting"; onClock: string }
  | { kind: "paused" }
  /** Picking for another team. automatic: an empty team with Wait, no confirm. */
  | { kind: "acting"; teamName: string; automatic: boolean }
  | { kind: "watching" }
  | { kind: "finished" };

/** Said to a Draft press while the last one has no answer yet. */
export const STILL_SENDING = "Still sending your pick.";

export function canDraft(turn: DraftTurn): boolean {
  return turn.kind === "mine" || turn.kind === "acting";
}

export function turnText(turn: DraftTurn): string {
  switch (turn.kind) {
    case "mine":
      return "Your turn. Draft anyone on this list.";
    case "waiting":
      return `You can draft on your turn. ${turn.onClock} is picking now.`;
    case "paused":
      return "The draft is paused. You can draft when it resumes.";
    case "acting":
      return `Picking for ${turn.teamName}. Choose anyone on this list.`;
    case "watching":
      return "You are watching. Take a team to draft.";
    case "finished":
      return "The draft is finished.";
  }
}

export function ReasonLine({
  id,
  text,
  refusal = false,
}: {
  id?: string;
  text: string;
  refusal?: boolean;
}) {
  return (
    <p
      id={id}
      className={
        refusal ? "border-l-4 border-flare-ink pl-3 text-sm text-ink" : "text-sm text-ink-muted"
      }
    >
      {text}
    </p>
  );
}
