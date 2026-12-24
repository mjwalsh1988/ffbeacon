import type { ChoiceChange } from "@/lib/league-blueprint/choices";

/** One control or fieldset in the panel, as the member sees it. */
export type ControlGroup = "never-trade" | "never-target" | "never-trade-with" | "direction" | "want-position";

/** The control a change is made with, so a refusal can be shown beside it. */
export function controlGroupOf(change: ChoiceChange): ControlGroup | null {
  if (change.kind === "direction") return "direction";
  if (change.kind !== "add" && change.kind !== "remove") return null;
  // Players and picks are one list to the reader.
  return change.list === "never-trade-player" || change.list === "never-trade-pick" ? "never-trade" : change.list;
}
